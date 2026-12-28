import mongoose, { Schema, type Document } from 'mongoose';
import type { DifficultyLevel, QuestionType } from '@examguard/types';

export interface IQuestion extends Document {
  organizationId: mongoose.Types.ObjectId;
  questionSetName: string;
  subject: string;
  sectionName: string;
  category: string;
  difficulty: DifficultyLevel;
  type: QuestionType;
  title: string;
  prompt: string;
  imageUrl?: string;
  options: Array<{ id: string; text: string; isCorrect: boolean }>;
  correctAnswer?: Schema.Types.Mixed;
  tolerance?: number;
  codingConfig?: {
    allowedLanguages: Array<'javascript' | 'python'>;
    starterCode: Record<string, string>;
    timeLimitMs: number;
    memoryLimitMb: number;
    testCases: Array<{
      id: string;
      input: string;
      expectedOutput: string;
      isHidden: boolean;
      weight: number;
    }>;
  };
  marks: number;
  negativeMarks: number;
  tags: string[];
  explanation?: string;
  version: number;
  archived: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const questionSchema = new Schema<IQuestion>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    questionSetName: { type: String, default: 'Default Assessment', trim: true, index: true },
    subject: { type: String, required: true, trim: true, index: true },
    sectionName: { type: String, default: 'General', trim: true, index: true },
    category: { type: String, required: true, trim: true },
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'HARD'], default: 'MEDIUM', index: true },
    type: {
      type: String,
      enum: ['MCQ', 'MSQ', 'TRUE_FALSE', 'NUMERICAL', 'SHORT_ANSWER', 'DESCRIPTIVE', 'CODING', 'IMAGE_BASED'],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    prompt: { type: String, required: true },
    imageUrl: { type: String },
    options: [
      {
        id: { type: String, required: true },
        text: { type: String, required: true },
        isCorrect: { type: Boolean, default: false },
      },
    ],
    correctAnswer: { type: Schema.Types.Mixed },
    tolerance: { type: Number, default: 0 },
    codingConfig: {
      allowedLanguages: { type: [String], default: ['javascript', 'python'] },
      starterCode: { type: Schema.Types.Mixed, default: {} },
      timeLimitMs: { type: Number, default: 2000 },
      memoryLimitMb: { type: Number, default: 128 },
      testCases: [
        {
          id: { type: String, required: true },
          input: { type: String, default: '' },
          expectedOutput: { type: String, required: true },
          isHidden: { type: Boolean, default: false },
          weight: { type: Number, default: 1 },
        },
      ],
    },
    marks: { type: Number, required: true, min: 0 },
    negativeMarks: { type: Number, default: 0, min: 0 },
    tags: { type: [String], default: [] },
    explanation: { type: String },
    version: { type: Number, default: 1 },
    archived: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

questionSchema.index({ organizationId: 1, subject: 1, archived: 1 });

export const QuestionModel = mongoose.model<IQuestion>('Question', questionSchema);
