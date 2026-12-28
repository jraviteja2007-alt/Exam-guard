import mongoose, { Schema, type Document } from 'mongoose';
import type { ExamMode, ExamStatus } from '@examguard/types';

export interface IExam extends Document {
  organizationId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  subject: string;
  targetYear: string;
  mode: ExamMode;
  status: ExamStatus;
  durationMinutes: number;
  startWindow: Date;
  endWindow: Date;
  timezone: string;
  totalMarks: number;
  passingMarks: number;
  negativeMarkingEnabled: boolean;
  randomizeQuestions: boolean;
  randomizeSections: boolean;
  monitoringPolicyId: mongoose.Types.ObjectId;
  monitoringPolicyVersion: number;
  allowedMaterials: string[];
  instructions: string[];
  deviceRequirements: {
    requireDesktopApp: boolean;
    requireWebcam: boolean;
    requireMicrophone: boolean;
    minScreenWidth: number;
    minScreenHeight: number;
  };
  publishResultsImmediately: boolean;
  questionIds: mongoose.Types.ObjectId[];
  centreIds: mongoose.Types.ObjectId[];
  assignedCandidateIds: mongoose.Types.ObjectId[];
  assignedInvigilatorIds: mongoose.Types.ObjectId[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const examSchema = new Schema<IExam>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    subject: { type: String, required: true, trim: true },
    targetYear: { type: String, default: 'ALL', trim: true },
    mode: {
      type: String,
      enum: ['ONLINE', 'OFFLINE', 'HYBRID', 'REMOTE', 'CENTRE'],
      default: 'ONLINE',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED', 'CANCELLED'],
      default: 'DRAFT',
      index: true,
    },
    durationMinutes: { type: Number, required: true, min: 1 },
    startWindow: { type: Date, required: true },
    endWindow: { type: Date, required: true },
    timezone: { type: String, default: 'UTC' },
    totalMarks: { type: Number, required: true, min: 0 },
    passingMarks: { type: Number, required: true, min: 0 },
    negativeMarkingEnabled: { type: Boolean, default: false },
    randomizeQuestions: { type: Boolean, default: false },
    randomizeSections: { type: Boolean, default: false },
    monitoringPolicyId: { type: Schema.Types.ObjectId, ref: 'MonitoringPolicy', required: true },
    monitoringPolicyVersion: { type: Number, default: 1 },
    allowedMaterials: { type: [String], default: ['None — closed-book assessment'] },
    instructions: {
      type: [String],
      default: [
        'Keep your face clearly visible inside the camera frame throughout the exam.',
        'Ensure adequate front lighting and minimize background conversation.',
        'Do not keep unauthorized mobile phones or secondary screens in view.',
        'Answers are saved automatically and synchronized continuously.',
      ],
    },
    deviceRequirements: {
      requireDesktopApp: { type: Boolean, default: false },
      requireWebcam: { type: Boolean, default: true },
      requireMicrophone: { type: Boolean, default: true },
      minScreenWidth: { type: Number, default: 1024 },
      minScreenHeight: { type: Number, default: 680 },
    },
    publishResultsImmediately: { type: Boolean, default: false },
    questionIds: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    centreIds: [{ type: Schema.Types.ObjectId, ref: 'ExamCentre' }],
    assignedCandidateIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    assignedInvigilatorIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

examSchema.index({ organizationId: 1, status: 1, startWindow: 1 });

export const ExamModel = mongoose.model<IExam>('Exam', examSchema);
