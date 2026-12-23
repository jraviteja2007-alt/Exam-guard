import type {
  AlertSeverity,
  CalibrationBaseline,
  EventLifecycleState,
  MonitoringEventRecord,
  MonitoringPolicy,
  ProctoringEventType,
  TechnicalQualityIndicators,
} from '@examguard/types';
import { CALM_CANDIDATE_WARNINGS, DEFAULT_MONITORING_RULES } from '@examguard/config';

export interface RawSignalObservation {
  eventType: ProctoringEventType;
  confidence: number;
  observedAtMs: number;
  technicalQuality: TechnicalQualityIndicators;
  metadata?: Record<string, unknown>;
}

interface PendingWindow {
  eventType: ProctoringEventType;
  firstObservedMs: number;
  lastObservedMs: number;
  consecutiveCount: number;
  maxConfidence: number;
  avgConfidence: number;
  emitted: boolean;
  activeEventId?: string;
}

export interface TemporalProcessorContext {
  organizationId: string;
  examId: string;
  sessionId: string;
  candidateId: string;
  deviceId: string;
  modelVersion: string;
  policy: Pick<MonitoringPolicy, 'version' | 'rules'>;
}

/**
 * Compute an explainable review-priority score (0-100) without protected attributes.
 */
export function computeReviewPriorityScore(params: {
  eventType: ProctoringEventType;
  durationMs: number;
  repetitionCount: number;
  confidence: number;
  hasEvidence: boolean;
  baseWeight: number;
}): number {
  const durationFactor = Math.min(20, Math.round((params.durationMs / 1000) * 1.5));
  const repetitionFactor = Math.min(20, Math.max(0, (params.repetitionCount - 1) * 6));
  const confidenceFactor = Math.round(params.confidence * 10);
  const evidenceBonus = params.hasEvidence ? 5 : 0;
  return Math.min(
    100,
    Math.max(1, params.baseWeight + durationFactor + repetitionFactor + confidenceFactor + evidenceBonus),
  );
}

/**
 * Temporal Event Processing Engine (Section 60):
 * Observed -> Pending Confirmation -> Confirmed Signal -> Alert Generated -> Resolved -> Human Reviewed
 */
export class TemporalEventProcessor {
  private pending = new Map<ProctoringEventType, PendingWindow>();
  private lastAlertAt = new Map<ProctoringEventType, number>();
  private repetitionCounts = new Map<ProctoringEventType, number>();
  private readonly minConsecutiveFrames: number;

  constructor(private ctx: TemporalProcessorContext, minConsecutiveFrames = 2) {
    this.minConsecutiveFrames = minConsecutiveFrames;
  }

  public updateContext(ctx: Partial<TemporalProcessorContext>): void {
    this.ctx = { ...this.ctx, ...ctx };
  }

  /**
   * Process a single instant transition event (e.g. TAB_SWITCH, FULLSCREEN_EXIT).
   */
  public recordTransition(
    eventType: ProctoringEventType,
    technicalQuality: TechnicalQualityIndicators,
    nowMs = Date.now(),
  ): MonitoringEventRecord | null {
    const rule = this.ctx.policy.rules[eventType] ?? DEFAULT_MONITORING_RULES[eventType];
    if (!rule.enabled) return null;

    const lastAlert = this.lastAlertAt.get(eventType);
    if (lastAlert !== undefined && nowMs - lastAlert < rule.cooldownMs) {
      return null;
    }

    const reps = (this.repetitionCounts.get(eventType) ?? 0) + 1;
    this.repetitionCounts.set(eventType, reps);
    this.lastAlertAt.set(eventType, nowMs);

    return this.buildEventRecord({
      eventType,
      lifecycleState: 'ALERT_GENERATED',
      startMs: nowMs,
      endMs: nowMs,
      confidence: 1.0,
      technicalQuality,
      severity: rule.severity,
      repetitionCount: reps,
      baseWeight: rule.reviewPriorityWeight,
      issueWarning: rule.issueWarning,
    });
  }

  /**
   * Process continuous frame/audio observations with temporal smoothing,
   * consecutive-frame confirmation, cooldowns, and deduplication.
   */
  public ingestObservations(
    observations: RawSignalObservation[],
    nowMs = Date.now(),
  ): { confirmedEvents: MonitoringEventRecord[]; resolvedEventIds: string[] } {
    const observedTypes = new Set<ProctoringEventType>();
    const confirmedEvents: MonitoringEventRecord[] = [];
    const resolvedEventIds: string[] = [];

    const hasFaceAbsenceOrCameraFailure = observations.some(
      (o) => o.eventType === 'NO_FACE' || o.eventType === 'CAMERA_DISABLED',
    );
    const BEHAVIORAL_POSE_EVENTS = new Set<ProctoringEventType>([
      'HEAD_TURN_LEFT',
      'HEAD_TURN_RIGHT',
      'HEAD_TURN_UP',
      'HEAD_TURN_DOWN',
      'GAZE_AWAY',
    ]);

    for (const obs of observations) {
      const rule = this.ctx.policy.rules[obs.eventType] ?? DEFAULT_MONITORING_RULES[obs.eventType];
      if (!rule || !rule.enabled) continue;

      // False-positive reduction: suppress pose/gaze signals during poor lighting, camera failure, or no-face
      if (BEHAVIORAL_POSE_EVENTS.has(obs.eventType)) {
        if (
          hasFaceAbsenceOrCameraFailure ||
          obs.technicalQuality.isTechnicalFailure ||
          obs.technicalQuality.frameBrightness < 35
        ) {
          continue;
        }
      }

      if (obs.confidence < rule.minConfidence) continue;

      observedTypes.add(obs.eventType);
      const existing = this.pending.get(obs.eventType);

      if (!existing) {
        this.pending.set(obs.eventType, {
          eventType: obs.eventType,
          firstObservedMs: obs.observedAtMs,
          lastObservedMs: obs.observedAtMs,
          consecutiveCount: 1,
          maxConfidence: obs.confidence,
          avgConfidence: obs.confidence,
          emitted: false,
        });
        continue;
      }

      const nextCount = existing.consecutiveCount + 1;
      existing.lastObservedMs = obs.observedAtMs;
      existing.consecutiveCount = nextCount;
      existing.maxConfidence = Math.max(existing.maxConfidence, obs.confidence);
      // Exponential moving average smoothing (reduces single-frame confidence spikes)
      existing.avgConfidence = 0.6 * obs.confidence + 0.4 * existing.avgConfidence;

      const elapsedMs = existing.lastObservedMs - existing.firstObservedMs;
      const framesThreshold = rule.minDurationMs === 0 ? 1 : this.minConsecutiveFrames;

      if (!existing.emitted && nextCount >= framesThreshold && elapsedMs >= rule.minDurationMs) {
        const lastAlert = this.lastAlertAt.get(obs.eventType);
        if (lastAlert === undefined || nowMs - lastAlert >= rule.cooldownMs) {
          const reps = (this.repetitionCounts.get(obs.eventType) ?? 0) + 1;
          this.repetitionCounts.set(obs.eventType, reps);
          this.lastAlertAt.set(obs.eventType, nowMs);
          existing.emitted = true;

          const record = this.buildEventRecord({
            eventType: obs.eventType,
            lifecycleState: 'ALERT_GENERATED',
            startMs: existing.firstObservedMs,
            endMs: existing.lastObservedMs,
            confidence: Number(existing.avgConfidence.toFixed(3)),
            technicalQuality: obs.technicalQuality,
            severity: obs.technicalQuality.isTechnicalFailure ? 'CRITICAL_TECHNICAL' : rule.severity,
            repetitionCount: reps,
            baseWeight: rule.reviewPriorityWeight,
            issueWarning: rule.issueWarning,
          });
          existing.activeEventId = record.eventId;
          confirmedEvents.push(record);
        }
      }
    }

    // Resolve any pending windows that are no longer observed
    for (const [type, win] of this.pending.entries()) {
      if (!observedTypes.has(type) && nowMs - win.lastObservedMs > 1200) {
        if (win.emitted && win.activeEventId) {
          resolvedEventIds.push(win.activeEventId);
        }
        this.pending.delete(type);
      }
    }

    return { confirmedEvents, resolvedEventIds };
  }

  private buildEventRecord(params: {
    eventType: ProctoringEventType;
    lifecycleState: EventLifecycleState;
    startMs: number;
    endMs: number;
    confidence: number;
    technicalQuality: TechnicalQualityIndicators;
    severity: AlertSeverity;
    repetitionCount: number;
    baseWeight: number;
    issueWarning: boolean;
  }): MonitoringEventRecord {
    const durationMs = Math.max(0, params.endMs - params.startMs);
    const eventId = `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    return {
      eventId,
      organizationId: this.ctx.organizationId,
      examId: this.ctx.examId,
      sessionId: this.ctx.sessionId,
      candidateId: this.ctx.candidateId,
      deviceId: this.ctx.deviceId,
      eventType: params.eventType,
      lifecycleState: params.lifecycleState,
      startTimestamp: new Date(params.startMs).toISOString(),
      endTimestamp: new Date(params.endMs).toISOString(),
      durationMs,
      confidence: params.confidence,
      evidenceRefs: [],
      technicalQuality: params.technicalQuality,
      severity: params.severity,
      priorityScore: computeReviewPriorityScore({
        eventType: params.eventType,
        durationMs,
        repetitionCount: params.repetitionCount,
        confidence: params.confidence,
        hasEvidence: false,
        baseWeight: params.baseWeight,
      }),
      policyVersion: this.ctx.policy.version,
      modelVersion: this.ctx.modelVersion,
      reviewStatus: 'PENDING_REVIEW',
      warningIssued: params.issueWarning ? CALM_CANDIDATE_WARNINGS[params.eventType] : undefined,
      syncStatus: 'PENDING',
    };
  }
}

export function createDefaultCalibrationBaseline(): CalibrationBaseline {
  return {
    neutralYaw: 0,
    neutralPitch: 0,
    neutralRoll: 0,
    gazeCenterX: 0.5,
    gazeCenterY: 0.5,
    ambientAudioRms: 0.02,
    lightingScore: 0.8,
    faceConfidence: 0.9,
    calibratedAt: new Date().toISOString(),
  };
}

export interface AdaptiveThresholdContext {
  lightingScore: number;
  gazeAccommodation?: boolean;
  ambientAudioRms?: number;
}

/**
 * Adaptively adjusts detection thresholds for environmental fairness (lighting, accommodations)
 * without using any protected characteristics.
 */
export function computeAdaptiveThresholds(
  base: { minConfidence: number; minDurationMs: number },
  ctx: AdaptiveThresholdContext,
): { minConfidence: number; minDurationMs: number; adjustmentReason: string[] } {
  let minConfidence = base.minConfidence;
  let minDurationMs = base.minDurationMs;
  const reasons: string[] = [];

  if (ctx.lightingScore < 0.45) {
    minDurationMs += 1500;
    minConfidence = Math.min(0.95, Number((minConfidence + 0.05).toFixed(2)));
    reasons.push('Low-light buffer (+1.5s duration, +0.05 confidence)');
  }
  if (ctx.gazeAccommodation) {
    minDurationMs += 2000;
    reasons.push('Approved gaze accommodation (+2.0s duration)');
  }
  if (typeof ctx.ambientAudioRms === 'number' && ctx.ambientAudioRms > 0.08) {
    minConfidence = Math.min(0.95, Number((minConfidence + 0.05).toFixed(2)));
    reasons.push('Elevated ambient noise floor (+0.05 confidence)');
  }

  return { minConfidence, minDurationMs, adjustmentReason: reasons };
}

export interface CorrelatedIncidentCluster {
  clusterId: string;
  windowStart: string;
  windowEnd: string;
  eventTypes: ProctoringEventType[];
  eventCount: number;
  correlationScore: number;
  explanation: string;
}

/**
 * Correlates co-occurring signals within a rolling time window for prioritized human review.
 */
export function correlateTemporalIncidents(
  events: Array<{ eventType: ProctoringEventType; startTimestamp: string; confidence: number }>,
  windowMs = 15_000,
): CorrelatedIncidentCluster[] {
  if (events.length === 0) return [];
  const sorted = [...events].sort(
    (a, b) => new Date(a.startTimestamp).getTime() - new Date(b.startTimestamp).getTime(),
  );

  const clusters: CorrelatedIncidentCluster[] = [];
  let bucket: typeof sorted = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prevMs = new Date(bucket[bucket.length - 1].startTimestamp).getTime();
    const curMs = new Date(sorted[i].startTimestamp).getTime();
    if (curMs - prevMs <= windowMs) {
      bucket.push(sorted[i]);
    } else {
      if (bucket.length >= 2) {
        const types = Array.from(new Set(bucket.map((e) => e.eventType)));
        const avgConf = bucket.reduce((s, e) => s + e.confidence, 0) / bucket.length;
        const score = Math.min(100, Math.round(types.length * 22 + bucket.length * 8 + avgConf * 20));
        clusters.push({
          clusterId: `corr_${clusters.length + 1}`,
          windowStart: bucket[0].startTimestamp,
          windowEnd: bucket[bucket.length - 1].startTimestamp,
          eventTypes: types,
          eventCount: bucket.length,
          correlationScore: score,
          explanation: `${bucket.length} signals (${types.join(', ')}) occurred within ${Math.round(windowMs / 1000)}s window; prioritized for human review.`,
        });
      }
      bucket = [sorted[i]];
    }
  }

  if (bucket.length >= 2) {
    const types = Array.from(new Set(bucket.map((e) => e.eventType)));
    const avgConf = bucket.reduce((s, e) => s + e.confidence, 0) / bucket.length;
    const score = Math.min(100, Math.round(types.length * 22 + bucket.length * 8 + avgConf * 20));
    clusters.push({
      clusterId: `corr_${clusters.length + 1}`,
      windowStart: bucket[0].startTimestamp,
      windowEnd: bucket[bucket.length - 1].startTimestamp,
      eventTypes: types,
      eventCount: bucket.length,
      correlationScore: score,
      explanation: `${bucket.length} signals (${types.join(', ')}) occurred within ${Math.round(windowMs / 1000)}s window; prioritized for human review.`,
    });
  }

  return clusters;
}

/**
 * Generates an explainable alert breakdown for invigilators and candidate transparency logs.
 */
export function buildExplainableAlert(
  event: Pick<MonitoringEventRecord, 'eventType' | 'durationMs' | 'confidence' | 'technicalQuality' | 'priorityScore'>,
  threshold: { minConfidence: number; minDurationMs: number },
) {
  return {
    eventType: event.eventType,
    priorityScore: event.priorityScore,
    factors: [
      `Observed confidence ${(event.confidence * 100).toFixed(0)}% vs threshold ${(threshold.minConfidence * 100).toFixed(0)}%`,
      `Observed duration ${(event.durationMs / 1000).toFixed(1)}s vs threshold ${(threshold.minDurationMs / 1000).toFixed(1)}s`,
      `Frame brightness: ${event.technicalQuality.frameBrightness}; FPS: ${event.technicalQuality.fps}`,
    ],
    advisoryNote: 'AI signal only — requires human invigilator review before any determination.',
  };
}
