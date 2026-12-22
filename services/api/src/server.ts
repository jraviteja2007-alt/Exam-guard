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

  const { server } = createApp();
  server.listen(env.API_PORT, () => {
    console.log(`[ExamGuard API] Server listening on http://localhost:${env.API_PORT}`);
  });
}

void main();
