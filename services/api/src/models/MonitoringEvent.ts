import mongoose, { Schema, type Document } from 'mongoose';
import type {
  AlertSeverity,
  EventLifecycleState,
  IncidentReviewStatus,
  ProctoringEventType,
  SyncStatus,
  TechnicalQualityIndicators,
} from '@examguard/types';

export interface IMonitoringEvent extends Document {
  eventId: string;
  organizationId: mongoose.Types.ObjectId;
  examId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  candidateId: mongoose.Types.ObjectId;
  deviceId: string;
  eventType: ProctoringEventType;
  lifecycleState: EventLifecycleState;
  startTimestamp: Date;
  endTimestamp?: Date;
  durationMs: number;
  confidence: number;
  evidenceRefs: string[];
  technicalQuality: TechnicalQualityIndicators;
  severity: AlertSeverity;
  priorityScore: number;
  policyVersion: number;
  modelVersion: string;
  reviewStatus: IncidentReviewStatus;
  warningIssued?: string;
  reviewerId?: mongoose.Types.ObjectId;
  reviewerNotes?: string;
  reviewedAt?: Date;
  reviewHistory: Array<{
    status: IncidentReviewStatus;
    reviewerId: string;
    notes?: string;
    reason?: string;
    at: Date;
  }>;
  syncStatus: SyncStatus;
  isSimulated: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const monitoringEventSchema = new Schema<IMonitoringEvent>(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ExamSession', required: true, index: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true },
    eventType: { type: String, required: true, index: true },
    lifecycleState: {
      type: String,
      enum: ['OBSERVED', 'PENDING_CONFIRMATION', 'CONFIRMED_SIGNAL', 'ALERT_GENERATED', 'RESOLVED', 'HUMAN_REVIEWED'],
      default: 'ALERT_GENERATED',
    },
    startTimestamp: { type: Date, required: true, index: true },
    endTimestamp: { type: Date },
    durationMs: { type: Number, default: 0 },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    evidenceRefs: { type: [String], default: [] },
    technicalQuality: { type: Schema.Types.Mixed, required: true },
    severity: {
      type: String,
      enum: ['INFORMATIONAL', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL_TECHNICAL'],
      required: true,
      index: true,
    },
    priorityScore: { type: Number, default: 10, index: true },
    policyVersion: { type: Number, default: 1 },
    modelVersion: { type: String, default: 'hybrid-1.0' },
    reviewStatus: {
      type: String,
      enum: ['PENDING_REVIEW', 'UNDER_REVIEW', 'DISMISSED', 'CONFIRMED_VIOLATION', 'INCONCLUSIVE', 'ESCALATED', 'APPEALED', 'RESOLVED'],
      default: 'PENDING_REVIEW',
      index: true,
    },
    warningIssued: { type: String },
    reviewerId: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewerNotes: { type: String },
    reviewedAt: { type: Date },
    reviewHistory: [
      {
        status: { type: String, required: true },
        reviewerId: { type: String, required: true },
        notes: { type: String },
        reason: { type: String },
        at: { type: Date, default: Date.now },
      },
    ],
    syncStatus: { type: String, enum: ['PENDING', 'SYNCED', 'CONFLICT', 'FAILED'], default: 'SYNCED' },
    isSimulated: { type: Boolean, default: false },
  },
  { timestamps: true },
);

monitoringEventSchema.index({ organizationId: 1, reviewStatus: 1, priorityScore: -1 });

export const MonitoringEventModel = mongoose.model<IMonitoringEvent>(
  'MonitoringEvent',
  monitoringEventSchema,
);
