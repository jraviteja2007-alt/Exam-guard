import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_MONITORING_RULES } from '@examguard/config';
import {
  TemporalEventProcessor,
  buildExplainableAlert,
  buildTechnicalQualityBaseline,
  computeAdaptiveThresholds,
  computeReviewPriorityScore,
  correlateTemporalIncidents,
} from '../dist/index.js';

describe('ExamGuard Proctoring Temporal Engine', () => {
  it('requires consecutive frames and minimum duration before confirming signal', () => {
    const processor = new TemporalEventProcessor(
      {
        organizationId: 'org1',
        examId: 'ex1',
        sessionId: 'sess1',
        candidateId: 'cand1',
        deviceId: 'web',
        modelVersion: 'test-1.0',
        policy: { version: 1, rules: DEFAULT_MONITORING_RULES },
      },
      2,
    );

    const quality = buildTechnicalQualityBaseline();
    // Frame 1 at t=0 -> OBSERVED, not yet confirmed (minDurationMs = 2000 for MULTIPLE_FACES)
    const r1 = processor.ingestObservations(
      [{ eventType: 'MULTIPLE_FACES', confidence: 0.9, observedAtMs: 1000, technicalQuality: quality }],
      1000,
    );
    assert.equal(r1.confirmedEvents.length, 0);

    // Frame 2 at t=1500ms -> still < 2000ms
    const r2 = processor.ingestObservations(
      [{ eventType: 'MULTIPLE_FACES', confidence: 0.9, observedAtMs: 2500, technicalQuality: quality }],
      2500,
    );
    assert.equal(r2.confirmedEvents.length, 0);

    // Frame 3 at t=3200ms -> elapsed 2200ms >= 2000ms -> ALERT_GENERATED!
    const r3 = processor.ingestObservations(
      [{ eventType: 'MULTIPLE_FACES', confidence: 0.92, observedAtMs: 3200, technicalQuality: quality }],
      3200,
    );
    assert.equal(r3.confirmedEvents.length, 1);
    assert.equal(r3.confirmedEvents[0].eventType, 'MULTIPLE_FACES');
    assert.equal(r3.confirmedEvents[0].lifecycleState, 'ALERT_GENERATED');
  });

  it('computes explainable review priority scores bounded 1..100', () => {
    const score = computeReviewPriorityScore({
      eventType: 'PHONE_DETECTED',
      durationMs: 4000,
      repetitionCount: 2,
      confidence: 0.85,
      hasEvidence: true,
      baseWeight: 50,
    });
    assert.ok(score >= 50 && score <= 100);
  });

  it('suppresses gaze and head-turn false positives in poor lighting or when no face is visible', () => {
    const processor = new TemporalEventProcessor(
      {
        organizationId: 'org1',
        examId: 'ex1',
        sessionId: 'sess1',
        candidateId: 'cand1',
        deviceId: 'web',
        modelVersion: 'test-1.0',
        policy: { version: 1, rules: DEFAULT_MONITORING_RULES },
      },
      2,
    );

    const lowLightQuality = buildTechnicalQualityBaseline({ frameBrightness: 22 });
    const r1 = processor.ingestObservations(
      [{ eventType: 'GAZE_AWAY', confidence: 0.9, observedAtMs: 1000, technicalQuality: lowLightQuality }],
      1000,
    );
    const r2 = processor.ingestObservations(
      [{ eventType: 'GAZE_AWAY', confidence: 0.9, observedAtMs: 6000, technicalQuality: lowLightQuality }],
      6000,
    );
    assert.equal(r1.confirmedEvents.length, 0);
    assert.equal(r2.confirmedEvents.length, 0);

    // Cross-event suppression: NO_FACE + HEAD_TURN_LEFT -> HEAD_TURN_LEFT suppressed
    const normalQ = buildTechnicalQualityBaseline({ frameBrightness: 130 });
    processor.ingestObservations(
      [
        { eventType: 'NO_FACE', confidence: 0.9, observedAtMs: 10000, technicalQuality: normalQ },
        { eventType: 'HEAD_TURN_LEFT', confidence: 0.9, observedAtMs: 10000, technicalQuality: normalQ },
      ],
      10000,
    );
    const r3 = processor.ingestObservations(
      [
        { eventType: 'NO_FACE', confidence: 0.9, observedAtMs: 16000, technicalQuality: normalQ },
        { eventType: 'HEAD_TURN_LEFT', confidence: 0.9, observedAtMs: 16000, technicalQuality: normalQ },
      ],
      16000,
    );
    assert.equal(r3.confirmedEvents.length, 1);
    assert.equal(r3.confirmedEvents[0].eventType, 'NO_FACE');
  });

  it('computes adaptive thresholds, temporal correlations, and explainable alerts', () => {
    const adapted = computeAdaptiveThresholds(
      { minConfidence: 0.65, minDurationMs: 3000 },
      { lightingScore: 0.3, gazeAccommodation: true },
    );
    assert.equal(adapted.minDurationMs, 6500);
    assert.equal(adapted.minConfidence, 0.7);
    assert.equal(adapted.adjustmentReason.length, 2);

    const clusters = correlateTemporalIncidents([
      { eventType: 'HEAD_TURN_LEFT', startTimestamp: '2026-12-23T10:00:00.000Z', confidence: 0.85 },
      { eventType: 'GAZE_AWAY', startTimestamp: '2026-12-23T10:00:05.000Z', confidence: 0.8 },
    ]);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].eventCount, 2);
    assert.ok(clusters[0].correlationScore > 0);

    const explanation = buildExplainableAlert(
      {
        eventType: 'GAZE_AWAY',
        durationMs: 4500,
        confidence: 0.82,
        priorityScore: 55,
        technicalQuality: buildTechnicalQualityBaseline(),
      },
      { minConfidence: 0.6, minDurationMs: 4000 },
    );
    assert.equal(explanation.factors.length, 3);
    assert.ok(explanation.advisoryNote.includes('human invigilator review'));
  });
});
