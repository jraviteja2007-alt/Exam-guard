// MongoDB Index & Migration Verification Script
// Run via: pnpm --filter @examguard/api exec tsx ../../database/migrate.ts
import { connectDatabase, disconnectDatabase } from '../services/api/src/config/database.js';
import { AuditLogModel } from '../services/api/src/models/AuditLog.js';
import { EvidenceItemModel } from '../services/api/src/models/EvidenceItem.js';
import { ExamModel } from '../services/api/src/models/Exam.js';
import { ExamResultModel } from '../services/api/src/models/ExamResult.js';
import { ExamSessionModel } from '../services/api/src/models/ExamSession.js';
import { MonitoringEventModel } from '../services/api/src/models/MonitoringEvent.js';
import { OrganizationModel } from '../services/api/src/models/Organization.js';
import { QuestionModel } from '../services/api/src/models/Question.js';
import { UserModel } from '../services/api/src/models/User.js';

async function migrate() {
  await connectDatabase();
  await Promise.all([
    OrganizationModel.syncIndexes(),
    UserModel.syncIndexes(),
    QuestionModel.syncIndexes(),
    ExamModel.syncIndexes(),
    ExamSessionModel.syncIndexes(),
    MonitoringEventModel.syncIndexes(),
    EvidenceItemModel.syncIndexes(),
    ExamResultModel.syncIndexes(),
    AuditLogModel.syncIndexes(),
  ]);
  console.log('[ExamGuard DB] All MongoDB indexes synchronized.');
  await disconnectDatabase();
}

void migrate();
