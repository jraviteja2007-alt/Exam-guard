import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { EncryptedSqliteStore } from './offlineStore.js';

describe('Desktop EncryptedSqliteStore Crash Recovery', () => {
  it('recovers encrypted packages, answers, and events cleanly after simulated process crash', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'examguard-crash-test-'));
    const key = crypto.randomBytes(32);

    try {
      // Session 1: write package, answer, and event, then drop instance (simulating crash)
      const store1 = new EncryptedSqliteStore(tmpDir, key);
      await store1.init();
      await store1.savePackage('exam_1', JSON.stringify({ title: 'Crash Recovery Exam' }), 'sig123');
      await store1.saveAnswer(
        'exam_1',
        'q1',
        JSON.stringify({ questionId: 'q1', selectedOptionIds: ['b'], paletteStatus: 'ANSWERED' }),
      );
      await store1.recordEvent('evt_1', 'exam_1', JSON.stringify({ eventType: 'TAB_SWITCH' }));

      // Session 2: new store instance reading encrypted SQLite from disk
      const store2 = new EncryptedSqliteStore(tmpDir, key);
      await store2.init();

      const pkgs = store2.listPackages();
      assert.equal(pkgs.length, 1);
      assert.equal(pkgs[0].examId, 'exam_1');

      const savedAnswers = store2.getSavedAnswers('exam_1') as Record<
        string,
        { selectedOptionIds: string[] }
      >;
      assert.deepEqual(savedAnswers.q1.selectedOptionIds, ['b']);

      const pending = store2.getPendingSyncData('exam_1');
      assert.equal(pending.answers.length, 1);
      assert.equal(pending.events.length, 1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
