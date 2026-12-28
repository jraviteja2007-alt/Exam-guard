import mongoose, { Schema, type Document } from 'mongoose';
import type { UserRole } from '@examguard/types';

export interface IUser extends Document {
  organizationId: mongoose.Types.ObjectId;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  candidateCode?: string;
  rollNumber?: string;
  academicYear?: string;
  collegeName?: string;
  department?: string;
  mfaEnabled: boolean;
  mfaSecret?: string;
  emailVerified: boolean;
  isActive: boolean;
  refreshTokenVersion: number;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  accommodations?: {
    extraTimePercent?: number;
    permittedBreaks?: number;
    screenReaderMode?: boolean;
    gazeAccommodation?: boolean;
    notes?: string;
  };
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    fullName: { type: String, required: true, trim: true },
    role: {
      type: String,
      enum: ['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'CANDIDATE', 'TECH_SUPPORT'],
      required: true,
      index: true,
    },
    candidateCode: { type: String, trim: true },
    rollNumber: { type: String, trim: true },
    academicYear: { type: String, trim: true },
    collegeName: { type: String, trim: true },
    department: { type: String, trim: true },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String },
    emailVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    refreshTokenVersion: { type: Number, default: 0 },
    passwordResetTokenHash: { type: String },
    passwordResetExpiresAt: { type: Date },
    accommodations: {
      extraTimePercent: { type: Number, default: 0 },
      permittedBreaks: { type: Number, default: 0 },
      screenReaderMode: { type: Boolean, default: false },
      gazeAccommodation: { type: Boolean, default: false },
      notes: { type: String },
    },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ organizationId: 1, role: 1 });
userSchema.index({ organizationId: 1, candidateCode: 1 });

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    const obj = ret as unknown as Record<string, unknown>;
    delete obj.passwordHash;
    delete obj.mfaSecret;
    delete obj.passwordResetTokenHash;
    return obj;
  },
});

export const UserModel = mongoose.model<IUser>('User', userSchema);
