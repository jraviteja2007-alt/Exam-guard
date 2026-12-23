import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const requireFromApi = createRequire(path.join(rootDir, 'services/api/package.json'));
const mongoose = requireFromApi('mongoose');
const { EJSON } = mongoose.mongo.BSON;

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/examguard_ai';
const verifyRestore = process.argv.includes('--verify-restore');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(rootDir, 'storage', 'backups', stamp);
  const collectionsDir = path.join(backupDir, 'collections');
  await fs.mkdir(collectionsDir, { recursive: true });

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;
  const cols = await db.listCollections().toArray();

  const manifest = {
    createdAt: new Date().toISOString(),
    sourceDb: db.databaseName,
    collections: [],
  };

  for (const col of cols) {
    const docs = await db.collection(col.name).find({}).toArray();
    const payload = Buffer.from(EJSON.stringify(docs, null, 2), 'utf8');
    const filePath = path.join(collectionsDir, `${col.name}.ejson`);
    await fs.writeFile(filePath, payload);
    manifest.collections.push({
      name: col.name,
      count: docs.length,
      bytes: payload.length,
      sha256: sha256(payload),
    });
  }

  await fs.writeFile(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`[BACKUP] Created ${backupDir} (${manifest.collections.length} collections)`);

  if (verifyRestore) {
    const verifyDbName = `${db.databaseName}_restore_verify`;
    const verifyDb = mongoose.connection.client.db(verifyDbName);
    await verifyDb.dropDatabase();

    for (const entry of manifest.collections) {
      const raw = await fs.readFile(path.join(collectionsDir, `${entry.name}.ejson`));
      if (sha256(raw) !== entry.sha256) {
        throw new Error(`Checksum mismatch for collection ${entry.name}`);
      }
      const docs = EJSON.parse(raw.toString('utf8'));
      if (docs.length > 0) {
        await verifyDb.collection(entry.name).insertMany(docs);
      }
      const restoredCount = await verifyDb.collection(entry.name).countDocuments();
      if (restoredCount !== entry.count) {
        throw new Error(`Count mismatch for ${entry.name}: expected ${entry.count}, got ${restoredCount}`);
      }
    }

    await verifyDb.dropDatabase();
    console.log(`[RESTORE-VERIFY] Verified checksums and lossless restore for all ${manifest.collections.length} collections`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[BACKUP] Failed:', err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
