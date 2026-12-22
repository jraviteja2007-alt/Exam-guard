import mongoose, { Schema, type Document } from 'mongoose';
import { DEFAULT_BRANDING } from '@examguard/config';

export interface IOrganization extends Document {
  name: string;
  slug: string;
  type: 'SCHOOL' | 'UNIVERSITY' | 'CORPORATE' | 'CERTIFICATION' | 'GOVERNMENT' | 'TRAINING';
  branding: {
    appName: string;
    tagline: string;
    logoUrl?: string;
    faviconUrl?: string;
    primaryColor: string;
    accentColor: string;
    supportEmail: string;
    supportPhone?: string;
    organizationLegalName: string;
    copyrightText: string;
  };
  retentionDays: number;
  departments: string[];
  integrationApiKeyHash?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: {
      type: String,
      enum: ['SCHOOL', 'UNIVERSITY', 'CORPORATE', 'CERTIFICATION', 'GOVERNMENT', 'TRAINING'],
      default: 'UNIVERSITY',
    },
    branding: {
      appName: { type: String, default: DEFAULT_BRANDING.appName },
      tagline: { type: String, default: DEFAULT_BRANDING.tagline },
      logoUrl: { type: String },
      faviconUrl: { type: String },
      primaryColor: { type: String, default: DEFAULT_BRANDING.primaryColor },
      accentColor: { type: String, default: DEFAULT_BRANDING.accentColor },
      supportEmail: { type: String, default: DEFAULT_BRANDING.supportEmail },
      supportPhone: { type: String, default: DEFAULT_BRANDING.supportPhone },
      organizationLegalName: { type: String, default: DEFAULT_BRANDING.organizationLegalName },
      copyrightText: { type: String, default: DEFAULT_BRANDING.copyrightText },
    },
    retentionDays: { type: Number, default: 90, min: 7, max: 3650 },
    departments: { type: [String], default: [] },
    integrationApiKeyHash: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const OrganizationModel = mongoose.model<IOrganization>('Organization', organizationSchema);
