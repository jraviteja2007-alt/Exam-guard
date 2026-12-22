import mongoose, { Schema, type Document } from 'mongoose';

export interface IExamResult extends Document {
  organizationId: mongoose.Types.ObjectId;
  examId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  candidateId: mongoose.Types.ObjectId;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  passed: boolean;
  published: boolean;
  integrityDetermination:
    | 'CLEARED'
    | 'PENDING_REVIEW'
    | 'MINOR_ADVISORY'
    | 'CONFIRMED_VIOLATION'
    | 'APPEAL_IN_PROGRESS';
  finalDeterminationNotes?: string;
  reviewedBy?: mongoose.Types.ObjectId;
  questionBreakdown: Array<{
    questionId: string;
    marksAwarded: number;
    maxMarks: number;
    isCorrect: boolean;
    needsManualGrading: boolean;
  }>;
  evaluatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const examResultSchema = new Schema<IExamResult>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ExamSession', required: true, unique: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    obtainedMarks: { type: Number, required: true },
    totalMarks: { type: Number, required: true },
    percentage: { type: Number, required: true },
    passed: { type: Boolean, required: true },
    published: { type: Boolean, default: false, index: true },
    integrityDetermination: {
      type: String,
      enum: ['CLEARED', 'PENDING_REVIEW', 'MINOR_ADVISORY', 'CONFIRMED_VIOLATION', 'APPEAL_IN_PROGRESS'],
      default: 'CLEARED',
    },
    finalDeterminationNotes: { type: String },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    questionBreakdown: { type: Schema.Types.Mixed, default: [] },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const ExamResultModel = mongoose.model<IExamResult>('ExamResult', examResultSchema);
