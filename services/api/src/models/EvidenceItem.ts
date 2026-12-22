import mongoose, { Schema, type Document } from 'mongoose';

export interface IEvidenceItem extends Document {
  evidenceId: string;
  organizationId: mongoose.Types.ObjectId;
  examId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId;
  candidateId: mongoose.Types.ObjectId;
  eventId: string;
  kind: 'IMAGE_SNAPSHOT' | 'VIDEO_CLIP' | 'AUDIO_CLIP' | 'METADATA';
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  encrypted: boolean;
  boundingBoxes?: Array<{ label: string; confidence: number; x: number; y: number; w: number; h: number }>;
  retentionExpiresAt: Date;
  createdAt: Date;
}

const evidenceItemSchema = new Schema<IEvidenceItem>(
  {
    evidenceId: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ExamSession', required: true, index: true },
    candidateId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    eventId: { type: String, required: true, index: true },
    kind: {
      type: String,
      enum: ['IMAGE_SNAPSHOT', 'VIDEO_CLIP', 'AUDIO_CLIP', 'METADATA'],
      default: 'IMAGE_SNAPSHOT',
    },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    encrypted: { type: Boolean, default: true },
    boundingBoxes: { type: Schema.Types.Mixed, default: [] },
    retentionExpiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);

export const EvidenceItemModel = mongoose.model<IEvidenceItem>('EvidenceItem', evidenceItemSchema);
