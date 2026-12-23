import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';

export class EncryptedSqliteStore {
  private db: Database | null = null;
  private readonly dbFilePath: string;
  private readonly key: Buffer;

  constructor(userDataDir: string, keyBuffer: Buffer) {
    this.dbFilePath = path.join(userDataDir, 'examguard-offline.sqlite.enc');
    if (keyBuffer.length !== 32) {
      throw new Error('EncryptedSqliteStore requires a 32-byte AES-256 key');
    }
    this.key = keyBuffer;
  }

  public async init(): Promise<void> {
    const SQL = await initSqlJs();
    try {
      const encrypted = await fs.readFile(this.dbFilePath);
      const iv = encrypted.subarray(0, 12);
      const tag = encrypted.subarray(12, 28);
      const ciphertext = encrypted.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAuthTag(tag);
      const rawDb = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      this.db = new SQL.Database(rawDb);
    } catch {
      this.db = new SQL.Database();
    }

    this.db.run(`
      CREATE TABLE IF NOT EXISTS offline_packages (
        exam_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        signature TEXT NOT NULL,
        downloaded_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS offline_answers (
        exam_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        answer_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (exam_id, question_id)
      );
      CREATE TABLE IF NOT EXISTS offline_events (
        event_id TEXT PRIMARY KEY,
        exam_id TEXT NOT NULL,
        event_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS sync_state (
        exam_id TEXT PRIMARY KEY,
        last_sync_at TEXT,
        submitted_at TEXT
      );
    `);
    await this.flush();
  }

  private async flush(): Promise<void> {
    if (!this.db) return;
    const data = Buffer.from(this.db.export());
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(data), cipher.final()]);
    const tag = cipher.getAuthTag();
    const tmpPath = `${this.dbFilePath}.tmp`;
    await fs.mkdir(path.dirname(this.dbFilePath), { recursive: true });
    await fs.writeFile(tmpPath, Buffer.concat([iv, tag, enc]));
    await fs.rename(tmpPath, this.dbFilePath);
  }

  public getSavedAnswers(examId: string): Record<string, unknown> {
    if (!this.db) return {};
    const stmt = this.db.prepare(
      `SELECT question_id, answer_json FROM offline_answers WHERE exam_id = ?`,
    );
    stmt.bind([examId]);
    const out: Record<string, unknown> = {};
    while (stmt.step()) {
      const r = stmt.getAsObject();
      out[String(r.question_id)] = JSON.parse(String(r.answer_json));
    }
    stmt.free();
    return out;
  }

  public async savePackage(examId: string, payloadJson: string, signature: string): Promise<void> {
    if (!this.db) throw new Error('Offline store not initialized');
    this.db.run(
      `INSERT OR REPLACE INTO offline_packages (exam_id, payload_json, signature, downloaded_at) VALUES (?, ?, ?, ?)`,
      [examId, payloadJson, signature, new Date().toISOString()],
    );
    await this.flush();
  }

  public listPackages(): Array<{ examId: string; payloadJson: string; signature: string; downloadedAt: string }> {
    if (!this.db) return [];
    const stmt = this.db.prepare(`SELECT exam_id, payload_json, signature, downloaded_at FROM offline_packages`);
    const rows: Array<{ examId: string; payloadJson: string; signature: string; downloadedAt: string }> = [];
    while (stmt.step()) {
      const r = stmt.getAsObject();
      rows.push({
        examId: String(r.exam_id),
        payloadJson: String(r.payload_json),
        signature: String(r.signature),
        downloadedAt: String(r.downloaded_at),
      });
    }
    stmt.free();
    return rows;
  }

  public async saveAnswer(examId: string, questionId: string, answerJson: string): Promise<void> {
    if (!this.db) throw new Error('Offline store not initialized');
    this.db.run(
      `INSERT OR REPLACE INTO offline_answers (exam_id, question_id, answer_json, updated_at, synced) VALUES (?, ?, ?, ?, 0)`,
      [examId, questionId, answerJson, new Date().toISOString()],
    );
    await this.flush();
  }

  public async recordEvent(eventId: string, examId: string, eventJson: string): Promise<void> {
    if (!this.db) throw new Error('Offline store not initialized');
    this.db.run(
      `INSERT OR REPLACE INTO offline_events (event_id, exam_id, event_json, created_at, synced) VALUES (?, ?, ?, ?, 0)`,
      [eventId, examId, eventJson, new Date().toISOString()],
    );
    await this.flush();
  }

  public getPendingSyncData(examId: string) {
    if (!this.db) return { answers: [], events: [], submittedAt: undefined as string | undefined };

    const ansStmt = this.db.prepare(
      `SELECT question_id, answer_json FROM offline_answers WHERE exam_id = ? AND synced = 0`,
    );
    ansStmt.bind([examId]);
    const answers: Array<{ questionId: string; answer: unknown }> = [];
    while (ansStmt.step()) {
      const r = ansStmt.getAsObject();
      answers.push({ questionId: String(r.question_id), answer: JSON.parse(String(r.answer_json)) });
    }
    ansStmt.free();

    const evtStmt = this.db.prepare(
      `SELECT event_json FROM offline_events WHERE exam_id = ? AND synced = 0`,
    );
    evtStmt.bind([examId]);
    const events: unknown[] = [];
    while (evtStmt.step()) {
      const r = evtStmt.getAsObject();
      events.push(JSON.parse(String(r.event_json)));
    }
    evtStmt.free();

    const stateStmt = this.db.prepare(`SELECT submitted_at FROM sync_state WHERE exam_id = ?`);
    stateStmt.bind([examId]);
    let submittedAt: string | undefined;
    if (stateStmt.step()) {
      const r = stateStmt.getAsObject();
      submittedAt = r.submitted_at ? String(r.submitted_at) : undefined;
    }
    stateStmt.free();

    return { answers, events, submittedAt };
  }

  public async markSubmitted(examId: string): Promise<void> {
    if (!this.db) return;
    this.db.run(
      `INSERT OR REPLACE INTO sync_state (exam_id, submitted_at) VALUES (?, ?)`,
      [examId, new Date().toISOString()],
    );
    await this.flush();
  }

  public async markSynced(examId: string): Promise<void> {
    if (!this.db) return;
    this.db.run(`UPDATE offline_answers SET synced = 1 WHERE exam_id = ?`, [examId]);
    this.db.run(`UPDATE offline_events SET synced = 1 WHERE exam_id = ?`, [examId]);
    this.db.run(
      `UPDATE sync_state SET last_sync_at = ? WHERE exam_id = ?`,
      [new Date().toISOString(), examId],
    );
    await this.flush();
  }
}
