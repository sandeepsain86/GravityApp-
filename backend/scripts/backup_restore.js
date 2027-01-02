const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { Pool } = require('pg');
const { getDatabaseConfig } = require('../src/config/shared');

const command = process.argv[2];
const backupDir = process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
const restoreFile = process.argv[3];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function config() {
  const database = getDatabaseConfig();
  return {
    host: database.host,
    port: database.port,
    database: database.database,
    user: database.user,
    password: database.password,
    ssl: database.ssl,
  };
}

function pgBin(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [
    process.env.PG_BIN && path.join(process.env.PG_BIN, exe),
    path.join('C:\\Program Files\\PostgreSQL\\18\\bin', exe),
    path.join('C:\\Program Files\\PostgreSQL\\17\\bin', exe),
    path.join('C:\\Program Files\\PostgreSQL\\16\\bin', exe),
    exe,
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === exe) return candidate;
    if (fs.existsSync(candidate)) return candidate;
  }
  return exe;
}

function pgEnv() {
  const db = config();
  return {
    ...process.env,
    PGPASSWORD: db.password || '',
    PGSSLMODE: db.ssl ? 'require' : 'disable',
  };
}

function run(name, args, env = process.env) {
  const result = spawnSync(name, args, { env, stdio: 'inherit' });
  if (result.error) fail(`${name} unavailable: ${result.error.message}`);
  if (result.status !== 0) fail(`${name} failed with exit code ${result.status}`);
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function writeChecksum(file) {
  const digest = sha256File(file);
  fs.writeFileSync(`${file}.sha256`, `${digest}  ${path.basename(file)}\n`);
  return digest;
}

function verifyChecksum(file) {
  const sidecar = `${file}.sha256`;
  if (!fs.existsSync(sidecar)) fail(`Checksum file missing: ${sidecar}`);
  const expected = fs.readFileSync(sidecar, 'utf8').trim().split(/\s+/)[0];
  const actual = sha256File(file);
  if (expected !== actual) fail('Backup checksum mismatch. Restore aborted.');
  return actual;
}

function copyOffsite(file) {
  const offsite = (process.env.BACKUP_OFFSITE_DIR || '').trim();
  if (!offsite) return null;
  fs.mkdirSync(offsite, { recursive: true });
  const target = path.join(offsite, path.basename(file));
  fs.copyFileSync(file, target);
  if (fs.existsSync(`${file}.sha256`)) {
    fs.copyFileSync(`${file}.sha256`, `${target}.sha256`);
  }
  return target;
}

function postgresBackup(file) {
  const db = config();
  run(pgBin('pg_dump'), [
    '-h', db.host,
    '-p', String(db.port),
    '-U', db.user,
    '-d', db.database,
    '-F', 'c',
    '-f', file,
  ], pgEnv());
}

function postgresRestore(file, databaseName) {
  const db = config();
  run(pgBin('pg_restore'), [
    '-h', db.host,
    '-p', String(db.port),
    '-U', db.user,
    '-d', databaseName || db.database,
    '--clean',
    '--if-exists',
    '--no-owner',
    file,
  ], pgEnv());
}

function sqliteFile() {
  const url = process.env.DATABASE_URL || '';
  if (!url) fail('DATABASE_URL is required for SQLite backup.');
  return url.replace(/^sqlite:/i, '').replace(/^file:/i, '');
}

function sqliteBackup(file) {
  const source = sqliteFile();
  const { DatabaseSync } = require('node:sqlite');
  const database = new DatabaseSync(source);
  const escaped = file.replace(/'/g, "''");
  database.exec(`VACUUM INTO '${escaped}'`);
  database.close();
}

function sqliteRestore(file) {
  const source = sqliteFile();
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.copyFileSync(file, source);
}

function backup() {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const sqlite = process.env.DATABASE_URL && /^sqlite:|^file:/i.test(process.env.DATABASE_URL);
  const file = path.join(backupDir, `gravityhub-${stamp}.${sqlite ? 'sqlite' : 'dump'}`);
  if (sqlite) sqliteBackup(file);
  else postgresBackup(file);
  const digest = writeChecksum(file);
  const offsite = copyOffsite(file);
  console.log(file);
  console.log(`sha256=${digest}`);
  if (offsite) console.log(`offsite=${offsite}`);
  return file;
}

function restore() {
  if (!restoreFile || !fs.existsSync(restoreFile)) fail('Restore file not found.');
  if (fs.existsSync(`${restoreFile}.sha256`)) verifyChecksum(restoreFile);
  if (process.env.DATABASE_URL && /^sqlite:|^file:/i.test(process.env.DATABASE_URL)) {
    sqliteRestore(restoreFile);
  } else {
    postgresRestore(restoreFile);
  }
  console.log('Restore complete.');
}

async function tableCounts(databaseName) {
  const pool = new Pool({ ...getDatabaseConfig(databaseName), max: 1 });
  try {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM public.users) AS users,
        (SELECT COUNT(*)::int FROM energy_provider.jobs) AS jobs,
        (SELECT COUNT(*)::int FROM schema_migrations) AS migrations
    `);
    return result.rows[0];
  } finally {
    await pool.end();
  }
}

async function restoreDrill() {
  const source = config();
  const drillName = `gravityhub_restore_drill_${Date.now()}`;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(drillName)) fail('Unsafe drill database name.');
  const file = backup();
  verifyChecksum(file);
  const admin = new Pool({ ...getDatabaseConfig('postgres'), max: 1 });
  try {
    await admin.query(`CREATE DATABASE "${drillName}"`);
  } finally {
    await admin.end();
  }
  try {
    postgresRestore(file, drillName);
    const [live, restored] = await Promise.all([
      tableCounts(source.database),
      tableCounts(drillName),
    ]);
    const matched = live.users === restored.users
      && live.jobs === restored.jobs
      && live.migrations === restored.migrations;
    console.log(JSON.stringify({ live, restored, matched, drillName, file }, null, 2));
    if (!matched) fail('Restore drill counts did not match the live database.');
    console.log('Restore drill passed.');
  } finally {
    const cleanup = new Pool({ ...getDatabaseConfig('postgres'), max: 1 });
    try {
      await cleanup.query(`DROP DATABASE IF EXISTS "${drillName}" WITH (FORCE)`);
    } finally {
      await cleanup.end();
    }
  }
}

if (command === 'backup') backup();
else if (command === 'restore') restore();
else if (command === 'restore-drill') {
  restoreDrill().catch((error) => fail(error.message));
} else fail('Usage: node scripts/backup_restore.js backup | restore <file> | restore-drill');
