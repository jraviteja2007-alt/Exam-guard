import type {
  MonitoringEventRecord,
  MonitoringPolicy,
  ProctoringEventType,
} from '@examguard/types';
import {
  BrowserActivityMonitor,
  TemporalEventProcessor,
  buildTechnicalQualityBaseline,
  runSystemCompatibilityCheck,
  type SystemCompatibilityReport,
} from '@examguard/proctoring';

export interface ExamGuardSDKConfig {
  apiBaseUrl: string;
  aiEngineUrl: string;
  integrationApiKey: string;
  organizationId: string;
  examId: string;
  sessionId: string;
  candidateId: string;
  deviceId: string;
  policy: Pick<MonitoringPolicy, 'version' | 'rules'>;
  onEventConfirmed?: (event: MonitoringEventRecord) => void;
  onCandidateWarning?: (message: string, eventType: ProctoringEventType) => void;
  onError?: (error: Error) => void;
}

/**
 * ExamGuard Independent AI Proctoring SDK (Module B).
 * Enables authorized third-party assessment platforms to embed
 * consent-based monitoring and dispatch verified events via documented REST APIs.
 */
export class ExamGuardSDK {
  private processor: TemporalEventProcessor;
  private browserMonitor: BrowserActivityMonitor;
  private active = false;

  constructor(private readonly config: ExamGuardSDKConfig) {
    this.processor = new TemporalEventProcessor({
      organizationId: config.organizationId,
      examId: config.examId,
      sessionId: config.sessionId,
      candidateId: config.candidateId,
      deviceId: config.deviceId,
      modelVersion: 'sdk-hybrid-1.0',
      policy: config.policy,
    });

    this.browserMonitor = new BrowserActivityMonitor(
      {
        onEvent: (eventType) => {
          const event = this.processor.recordTransition(
            eventType,
            buildTechnicalQualityBaseline(),
          );
          if (event) {
            void this.dispatchEvent(event);
          }
        },
      },
      { blockClipboard: false, monitorFullscreen: true },
    );
  }

  public async checkReadiness(): Promise<SystemCompatibilityReport> {
    return runSystemCompatibilityCheck({
      requireWebcam: true,
      requireMicrophone: true,
      aiEngineHealthUrl: `${this.config.aiEngineUrl}/health`,
    });
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    this.browserMonitor.start();
  }

  public stop(): void {
    this.active = false;
    this.browserMonitor.stop();
  }

  public async analyzeFrameBase64(imageBase64: string): Promise<void> {
    if (!this.active) return;
    try {
      const response = await fetch(`${this.config.aiEngineUrl}/api/v1/analyze/frame`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ExamGuard-Integration-Key': this.config.integrationApiKey,
        },
        body: JSON.stringify({
          session_id: this.config.sessionId,
          frame_base64: imageBase64,
        }),
      });
      if (!response.ok) {
        throw new Error(`AI engine returned ${response.status}`);
      }
      const payload = (await response.json()) as {
        observations?: Array<{
          event_type: ProctoringEventType;
          confidence: number;
        }>;
        quality?: {
          brightness: number;
          blur_score: number;
          is_technical_failure: boolean;
          failure_reason?: string;
        };
        latency_ms?: number;
      };

      const quality = buildTechnicalQualityBaseline({
        frameBrightness: payload.quality?.brightness ?? 128,
        blurScore: payload.quality?.blur_score ?? 100,
        modelLatencyMs: payload.latency_ms ?? 0,
        isTechnicalFailure: payload.quality?.is_technical_failure ?? false,
        failureReason: payload.quality?.failure_reason,
      });

      const now = Date.now();
      const { confirmedEvents } = this.processor.ingestObservations(
        (payload.observations ?? []).map((o) => ({
          eventType: o.event_type,
          confidence: o.confidence,
          observedAtMs: now,
          technicalQuality: quality,
        })),
        now,
      );

      for (const evt of confirmedEvents) {
        await this.dispatchEvent(evt);
      }
    } catch (err) {
      this.config.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private async dispatchEvent(event: MonitoringEventRecord): Promise<void> {
    this.config.onEventConfirmed?.(event);
    if (event.warningIssued) {
      this.config.onCandidateWarning?.(event.warningIssued, event.eventType);
    }

    try {
      await fetch(`${this.config.apiBaseUrl}/integrations/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ExamGuard-Integration-Key': this.config.integrationApiKey,
        },
        body: JSON.stringify(event),
      });
    } catch (err) {
      this.config.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }
}
