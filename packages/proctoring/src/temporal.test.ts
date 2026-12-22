import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_MONITORING_RULES } from '@examguard/config';
import {
  TemporalEventProcessor,
  buildTechnicalQualityBaseline,
  computeReviewPriorityScore,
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
});
