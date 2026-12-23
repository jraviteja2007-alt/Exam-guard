import http from 'node:http';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { errorHandler } from './middleware/http.js';
import { sanitizeNoSql } from './middleware/sanitize.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { examRouter } from './routes/exams.js';
import { createMonitoringRouter } from './routes/monitoring.js';
import { sessionRouter } from './routes/sessions.js';

export function createApp() {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(sanitizeNoSql);
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 2000, // Supports multi-candidate exam centres sharing a single NAT IP
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Only rate-limit repeated FAILED login/reset attempts per IP+email so valid students/centres are never locked out
  const failedAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : 'anon';
      return `${req.ip}:${email}`;
    },
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many failed login attempts for this account. Please wait 15 minutes or reset your password.',
      },
    },
  });

  // Socket.IO rooms for real-time invigilator alerts & candidate session messaging
  io.on('connection', (socket) => {
    socket.on('join:invigilator', (payload: { organizationId: string }) => {
      if (payload?.organizationId) {
        void socket.join(`org:${payload.organizationId}:invigilators`);
      }
    });
    socket.on('join:session', (payload: { sessionId: string }) => {
      if (payload?.sessionId) {
        void socket.join(`session:${payload.sessionId}`);
      }
    });
    socket.on('webrtc:signal', (payload: { targetRoom: string; signal: unknown; from: string }) => {
      if (payload?.targetRoom) {
        socket.to(payload.targetRoom).emit('webrtc:signal', payload);
      }
    });
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'examguard-api',
      timestamp: new Date().toISOString(),
    });
  });

  // OpenAPI 3.0 minimal specification endpoint
  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'ExamGuard AI Central API',
        version: '1.0.0',
        description: 'REST API for Examination Management, AI Proctoring Events, Offline Sync & Third-Party SDK',
      },
      servers: [{ url: '/api/v1' }],
      paths: {
        '/auth/login': { post: { summary: 'Authenticate user and issue JWT tokens' } },
        '/exams': { get: { summary: 'List examinations' }, post: { summary: 'Create examination' } },
        '/questions': { get: { summary: 'Search question bank' }, post: { summary: 'Create question' } },
        '/sessions/{id}/answers': { put: { summary: 'Autosave candidate answer' } },
        '/monitoring/events': { post: { summary: 'Persist confirmed monitoring event' } },
        '/integrations/events': { post: { summary: 'Third-party SDK event ingestion' } },
        '/sync/offline': { post: { summary: 'Idempotent offline package & session sync' } },
      },
    });
  });

  app.use('/api/v1/auth/login', failedAuthLimiter);
  app.use('/api/v1/auth/password-reset/request', failedAuthLimiter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1', adminRouter);
  app.use('/api/v1', examRouter);
  app.use('/api/v1', sessionRouter);
  app.use('/api/v1', createMonitoringRouter(io));

  app.use(errorHandler);

  return { app, server, io };
}
