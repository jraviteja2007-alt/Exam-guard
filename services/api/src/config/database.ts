import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    maxIdleTimeMS: 60000,
    maxPoolSize: 50,
    minPoolSize: 5,
  });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
