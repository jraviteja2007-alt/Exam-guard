import mongoose, { Schema, type Document } from 'mongoose';
import { DEFAULT_MONITORING_RULES } from '@examguard/config';
import type { MonitoringThresholdRule, ProctoringEventType } from '@examguard/types';

export interface IMonitoringPolicy extends Document {
  organizationId: mongoose.Types.ObjectId;
  name: string;
  version: number;
  webcamRequired: boolean;
  microphoneRequired: boolean;
  fullscreenRequired: boolean;
  tabSwitchLimitWarning: number;
  allowApprovedBreaks: boolean;
  maxBreakMinutes: number;
  evidenceCaptureMode: 'NONE' | 'EVENT_SNAPSHOT' | 'SHORT_CLIP';
  continuousRecording: boolean;
  rules: Record<ProctoringEventType, MonitoringThresholdRule>;
  history: Array<{ version: number; updatedAt: Date; updatedBy?: string; note?: string }>;
  createdAt: Date;
  updatedAt: Date;
}

const monitoringPolicySchema = new Schema<IMonitoringPolicy>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    version: { type: Number, default: 1 },
    webcamRequired: { type: Boolean, default: true },
    microphoneRequired: { type: Boolean, default: true },
    fullscreenRequired: { type: Boolean, default: true },
    tabSwitchLimitWarning: { type: Number, default: 3 },
    allowApprovedBreaks: { type: Boolean, default: true },
    maxBreakMinutes: { type: Number, default: 5 },
    evidenceCaptureMode: {
      type: String,
      enum: ['NONE', 'EVENT_SNAPSHOT', 'SHORT_CLIP'],
      default: 'EVENT_SNAPSHOT',
    },
    continuousRecording: { type: Boolean, default: false },
    rules: { type: Schema.Types.Mixed, default: () => DEFAULT_MONITORING_RULES },
    history: [
      {
        version: { type: Number, required: true },
        updatedAt: { type: Date, default: Date.now },
        updatedBy: { type: String },
        note: { type: String },
      },
    ],
  },
  { timestamps: true },
);

export const MonitoringPolicyModel = mongoose.model<IMonitoringPolicy>(
  'MonitoringPolicy',
  monitoringPolicySchema,
);
