import mongoose, { Schema, type Document } from 'mongoose';
import type { CalibrationBaseline, CandidateAnswer, SessionStatus, SyncStatus } from '@examguard/types';

export interface IExamSession extends Document {
  organizationId: mongoose.Types.ObjectId;
  examId: mongoose.Types.ObjectId;
  candidateId: mongoose.Types.ObjectId;
  deviceId: string;
  status: SessionStatus;
  lockedPolicyVersion: number;
  startedAt?: Date;
  authorizedEndAt?: Date;
  submittedAt?: Date;
  extraTimeMinutes: number;
  calibration?: CalibrationBaseline;
  identityVerification: {
    verified: boolean;
    method: 'ID_CODE' | 'MANUAL' | 'DOCUMENT' | 'ACCOMMODATED';
    verifiedBy?: string;
    verifiedAt?: Date;
    notes?: string;
  };
  instructionsAcknowledgedAt?: Date;
  privacyNoticeAcknowledgedAt?: Date;
  answers: Map<string, CandidateAnswer>;
  lastHeartbeatAt?: Date;
  connectionOnline: boolean;
  cameraActive: boolean;
  microphoneActive: boolean;
  onApprovedBreak: boolean;
  breakStartedAt?: Date;
  syncStatus: SyncStatus;
  terminationReason?: string;
  terminatedAt?: Date;
  rescuedAt?: Date;
  rescuedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const examSessionSchema = new Schema<IExamSession>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, default: 'web-browser' },
    status: {
      type: String,
      enum: ['NOT_STARTED', 'CALIBRATING', 'IN_PROGRESS', 'PAUSED', 'SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED', 'TERMINATED_TECH'],
      default: 'NOT_STARTED',
      index: true,
    },
    terminationReason: { type: String },
    terminatedAt: { type: Date },
    rescuedAt: { type: Date },
    rescuedBy: { type: String },
    lockedPolicyVersion: { type: Number, default: 1 },
    startedAt: { type: Date },
    authorizedEndAt: { type: Date },
    submittedAt: { type: Date },
    extraTimeMinutes: { type: Number, default: 0, min: 0 },
    calibration: { type: Schema.Types.Mixed },
    identityVerification: {
      verified: { type: Boolean, default: false },
      method: { type: String, enum: ['ID_CODE', 'MANUAL', 'DOCUMENT', 'ACCOMMODATED'], default: 'ID_CODE' },
      verifiedBy: { type: String },
      verifiedAt: { type: Date },
      notes: { type: String },
    },
    instructionsAcknowledgedAt: { type: Date },
    privacyNoticeAcknowledgedAt: { type: Date },
    answers: { type: Map, of: Schema.Types.Mixed, default: {} },
    lastHeartbeatAt: { type: Date },
    connectionOnline: { type: Boolean, default: true },
    cameraActive: { type: Boolean, default: false },
    microphoneActive: { type: Boolean, default: false },
    onApprovedBreak: { type: Boolean, default: false },
    breakStartedAt: { type: Date },
    syncStatus: { type: String, enum: ['PENDING', 'SYNCED', 'CONFLICT', 'FAILED'], default: 'SYNCED' },
  },
  { timestamps: true },
);

examSessionSchema.index({ organizationId: 1, examId: 1, candidateId: 1 }, { unique: true });

export const ExamSessionModel = mongoose.model<IExamSession>('ExamSession', examSessionSchema);
