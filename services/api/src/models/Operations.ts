import mongoose, { Schema, type Document } from 'mongoose';

export interface IExamCentre extends Document {
  organizationId: mongoose.Types.ObjectId;
  name: string;
  code: string;
  city: string;
  address: string;
  capacity: number;
  localGatewayUrl?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const examCentreSchema = new Schema<IExamCentre>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    address: { type: String, default: '' },
    capacity: { type: Number, default: 50 },
    localGatewayUrl: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

examCentreSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const ExamCentreModel = mongoose.model<IExamCentre>('ExamCentre', examCentreSchema);

export interface IRegisteredDevice extends Document {
  deviceId: string;
  organizationId: mongoose.Types.ObjectId;
  centreId?: mongoose.Types.ObjectId;
  hostname: string;
  platform: string;
  appVersion: string;
  status: 'ONLINE' | 'OFFLINE' | 'REVOKED';
  lastSyncAt?: Date;
  revokedAt?: Date;
  revokedReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const registeredDeviceSchema = new Schema<IRegisteredDevice>(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    centreId: { type: Schema.Types.ObjectId, ref: 'ExamCentre' },
    hostname: { type: String, required: true },
    platform: { type: String, default: 'Windows' },
    appVersion: { type: String, default: '1.0.0' },
    status: { type: String, enum: ['ONLINE', 'OFFLINE', 'REVOKED'], default: 'ONLINE' },
    lastSyncAt: { type: Date },
    revokedAt: { type: Date },
    revokedReason: { type: String },
  },
  { timestamps: true },
);

export const RegisteredDeviceModel = mongoose.model<IRegisteredDevice>(
  'RegisteredDevice',
  registeredDeviceSchema,
);

export interface INotification extends Document {
  organizationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  message: string;
  category: 'EXAM_INVITE' | 'REMINDER' | 'ALERT' | 'RESULT' | 'SYSTEM';
  read: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    category: {
      type: String,
      enum: ['EXAM_INVITE', 'REMINDER', 'ALERT', 'RESULT', 'SYSTEM'],
      default: 'SYSTEM',
    },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const NotificationModel = mongoose.model<INotification>('Notification', notificationSchema);

export interface ISyncRecord extends Document {
  idempotencyKey: string;
  organizationId: mongoose.Types.ObjectId;
  deviceId: string;
  sessionId: string;
  answersSynced: number;
  eventsSynced: number;
  evidenceSynced: number;
  status: 'COMPLETED' | 'CONFLICT_RESOLVED';
  processedAt: Date;
}

const syncRecordSchema = new Schema<ISyncRecord>(
  {
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    deviceId: { type: String, required: true },
    sessionId: { type: String, required: true },
    answersSynced: { type: Number, default: 0 },
    eventsSynced: { type: Number, default: 0 },
    evidenceSynced: { type: Number, default: 0 },
    status: { type: String, enum: ['COMPLETED', 'CONFLICT_RESOLVED'], default: 'COMPLETED' },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const SyncRecordModel = mongoose.model<ISyncRecord>('SyncRecord', syncRecordSchema);
