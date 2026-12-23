import mongoose from 'mongoose';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createApp } from './app.js';

async function main() {
  try {
    await connectDatabase();
    console.log(`[ExamGuard API] Connected to MongoDB at ${env.MONGODB_URI}`);
  } catch (err) {
    console.error('[ExamGuard API] Failed to connect to MongoDB:', err);
    process.exit(1);
  }

  const { server, io } = createApp();
  server.listen(env.API_PORT, () => {
    console.log(`[ExamGuard API] Server listening on http://localhost:${env.API_PORT}`);
  });

  let shuttingDown = false;
  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[ExamGuard API] Received ${signal}, draining connections...`);
    const forceTimer = setTimeout(() => {
      console.error('[ExamGuard API] Forced exit after graceful shutdown timeout.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    io.close();
    server.close(async () => {
      await mongoose.disconnect().catch(() => undefined);
      console.log('[ExamGuard API] Shutdown complete.');
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error('[ExamGuard API] Unhandled Rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[ExamGuard API] Uncaught Exception:', err);
    void shutdown('uncaughtException');
  });
}

void main();
