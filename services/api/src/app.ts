import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import type { AuthContext } from './middleware/auth.js';
import { errorHandler, wrapRouterAsync } from './middleware/http.js';
import { sanitizeNoSql } from './middleware/sanitize.js';
import { ExamSessionModel } from './models/ExamSession.js';
import { UserModel } from './models/User.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { examRouter } from './routes/exams.js';
import { createMonitoringRouter } from './routes/monitoring.js';
import { proctoringProxyRouter } from './routes/proctoringProxy.js';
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

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'", 'ws:', 'wss:', 'https:', 'http:', 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:', 'mediastream:'],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(sanitizeNoSql);

  const metrics = {
    startedAt: Date.now(),
    totalRequests: 0,
    status5xx: 0,
  };
  app.use((req, res, next) => {
    metrics.totalRequests += 1;
    res.on('finish', () => {
      if (res.statusCode >= 500) metrics.status5xx += 1;
    });
    next();
  });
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

  // Socket.IO JWT authentication middleware
  io.use(async (socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : undefined;
    if (!token) {
      next(new Error('UNAUTHORIZED: missing socket authentication token'));
      return;
    }
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthContext;
      const user = await UserModel.findById(decoded.userId).select(
        'isActive role organizationId refreshTokenVersion',
      );
      if (!user || !user.isActive || user.refreshTokenVersion !== decoded.refreshTokenVersion) {
        next(new Error('UNAUTHORIZED: session revoked or inactive'));
        return;
      }
      socket.data.auth = {
        userId: decoded.userId,
        organizationId: user.organizationId.toString(),
        role: user.role,
        email: decoded.email,
        fullName: decoded.fullName,
        refreshTokenVersion: user.refreshTokenVersion,
      } satisfies AuthContext;
      next();
    } catch {
      next(new Error('UNAUTHORIZED: invalid or expired socket token'));
    }
  });

  // Socket.IO rooms with strict RBAC & tenant-isolated authorization
  io.on('connection', (socket) => {
    const auth = socket.data.auth as AuthContext;

    socket.on('join:invigilator', (payload: { organizationId?: string }) => {
      if (!['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'].includes(auth.role)) {
        return;
      }
      const targetOrgId =
        auth.role === 'SUPER_ADMIN' && payload?.organizationId
          ? payload.organizationId
          : auth.organizationId;
      void socket.join(`org:${targetOrgId}:invigilators`);
    });

    socket.on('join:session', async (payload: { sessionId?: string }) => {
      if (!payload?.sessionId) return;
      const allowedSessionRoles = ['CANDIDATE', 'INVIGILATOR', 'ORG_ADMIN', 'SUPER_ADMIN'];
      if (!allowedSessionRoles.includes(auth.role)) {
        return;
      }
      const session = await ExamSessionModel.findById(payload.sessionId).select(
        'organizationId candidateId',
      );
      if (!session) return;
      if (auth.role !== 'SUPER_ADMIN' && session.organizationId.toString() !== auth.organizationId) {
        return;
      }
      if (auth.role === 'CANDIDATE' && session.candidateId.toString() !== auth.userId) {
        return;
      }
      void socket.join(`session:${payload.sessionId}`);
    });

    socket.on('webrtc:signal', (payload: { targetRoom?: string; signal: unknown; from?: string }) => {
      if (!payload?.targetRoom) return;
      if (!socket.rooms.has(payload.targetRoom)) return;
      socket.to(payload.targetRoom).emit('webrtc:signal', {
        ...payload,
        from: auth.userId,
      });
    });
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'examguard-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/readyz', async (_req, res) => {
    const mongoConnected = mongoose.connection.readyState === 1;
    let aiStatus: 'ok' | 'unreachable' = 'unreachable';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const r = await fetch(`${env.AI_ENGINE_URL}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (r.ok) aiStatus = 'ok';
    } catch {
      aiStatus = 'unreachable';
    }

    const ready = mongoConnected;
    res.status(ready ? 200 : 503).json({
      status: ready ? (aiStatus === 'ok' ? 'ready' : 'degraded') : 'unavailable',
      mongo: mongoConnected ? 'connected' : 'disconnected',
      aiEngine: aiStatus,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', (_req, res) => {
    const mem = process.memoryUsage();
    res.json({
      service: 'examguard-api',
      uptimeSeconds: Math.round((Date.now() - metrics.startedAt) / 1000),
      memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
      totalRequests: metrics.totalRequests,
      status5xx: metrics.status5xx,
      activeSocketConnections: io.engine.clientsCount,
      mongoReadyState: mongoose.connection.readyState,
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
  app.use('/api/v1/auth', wrapRouterAsync(authRouter));
  app.use('/api/v1', wrapRouterAsync(proctoringProxyRouter));
  app.use('/api/v1', wrapRouterAsync(adminRouter));
  app.use('/api/v1', wrapRouterAsync(examRouter));
  app.use('/api/v1', wrapRouterAsync(sessionRouter));
  app.use('/api/v1', wrapRouterAsync(createMonitoringRouter(io)));

  // Single-service production hosting: serve built React SPA if apps/web/dist exists
  const candidateDistPaths = [
    path.resolve(process.cwd(), 'apps/web/dist'),
    path.resolve(import.meta.dirname, '../../../apps/web/dist'),
  ];
  const webDistDir = candidateDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (webDistDir) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return { app, server, io };
}
