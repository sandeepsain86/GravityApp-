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
  throw new Error(message);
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

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return relative === ''
    || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function copyOffsite(file) {
  const offsite = (process.env.BACKUP_OFFSITE_DIR || '').trim();
  if (!offsite) return null;
  const targetDir = path.resolve(offsite);
  const localDir = path.resolve(backupDir);
  if (isWithin(localDir, targetDir)) {
    fail('BACKUP_OFFSITE_DIR must be outside the local backup directory.');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, path.basename(file));
  fs.copyFileSync(file, target);
  verifyChecksum(file);
  fs.copyFileSync(`${file}.sha256`, `${target}.sha256`);
  verifyChecksum(target);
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

function postgresRestore(file, databaseName, { clean = true } = {}) {
  const db = config();
  const args = [
    '-h', db.host,
    '-p', String(db.port),
    '-U', db.user,
    '-d', databaseName || db.database,
    '--no-owner',
    '--no-acl',
  ];
  if (clean) args.push('--clean', '--if-exists');
  args.push(file);
  run(pgBin('pg_restore'), args, pgEnv());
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

function backup({ includeOffsite = true } = {}) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const sqlite = process.env.DATABASE_URL && /^sqlite:|^file:/i.test(process.env.DATABASE_URL);
  const file = path.join(backupDir, `gravityhub-${stamp}.${sqlite ? 'sqlite' : 'dump'}`);
  if (sqlite) sqliteBackup(file);
  else postgresBackup(file);
  const digest = writeChecksum(file);
  const offsite = includeOffsite ? copyOffsite(file) : null;
  console.log(file);
  console.log(`sha256=${digest}`);
  if (offsite) console.log(`offsite=${offsite}`);
  else if (includeOffsite) console.warn('Offsite copy disabled; set BACKUP_OFFSITE_DIR to a network or synced off-device destination.');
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

const DRILL_TABLES = [
  { label: 'login', schema: 'public', table: 'users' },
  { label: 'jobs', schema: 'energy_provider', table: 'jobs' },
  { label: 'chats', schema: 'energy_provider', table: 'chat_threads' },
  { label: 'payments', schema: 'public', table: 'payments' },
  { label: 'migrations', schema: 'public', table: 'schema_migrations' },
];

function quoteIdentifier(identifier) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

async function databaseFingerprints(databaseName) {
  const pool = new Pool({ ...getDatabaseConfig(databaseName), max: 1 });
  try {
    const fingerprints = {};
    for (const { label, schema, table } of DRILL_TABLES) {
      const qualifiedTable = `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
      const result = await pool.query(`
        SELECT COUNT(*)::int AS row_count,
               md5(COALESCE(string_agg(row_data::text, E'\\n' ORDER BY row_data::text), '')) AS digest
        FROM (
          SELECT to_jsonb(source_row) AS row_data
          FROM ${qualifiedTable} AS source_row
        ) AS rows
      `);
      fingerprints[label] = result.rows[0];
    }
    return fingerprints;
  } finally {
    await pool.end();
  }
}

function configureIsolatedDrillDatabase() {
  const host = (process.env.MATRIX_TEST_DB_HOST || '').trim();
  const port = Number(process.env.MATRIX_TEST_DB_PORT);
  const user = (process.env.MATRIX_TEST_DB_USER || '').trim();
  const database = (process.env.MATRIX_TEST_DB_NAME || '').trim();
  const password = process.env.MATRIX_TEST_DB_PASSWORD === undefined
    ? ''
    : process.env.MATRIX_TEST_DB_PASSWORD;
  if (!['127.0.0.1', '::1'].includes(host)) {
    fail('Restore drill requires an explicit loopback MATRIX_TEST_DB_HOST.');
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    fail('MATRIX_TEST_DB_PORT must be an unprivileged TCP port.');
  }
  if (!/^gravityhub_[a-z0-9_]{2,40}_test$/.test(user)) {
    fail('MATRIX_TEST_DB_USER must be a dedicated test database role.');
  }
  if (!/^gravityhub_route_matrix_test_[0-9a-f]{12}$/.test(database)) {
    fail('MATRIX_TEST_DB_NAME must identify a disposable route-matrix database.');
  }
  process.env.NODE_ENV = 'test';
  process.env.DB_HOST = host;
  process.env.DB_PORT = String(port);
  process.env.DB_NAME = database;
  process.env.DB_USER = user;
  process.env.DB_PASSWORD = password;
  process.env.DB_SSL = 'false';
  delete process.env.DATABASE_URL;
  return config();
}

async function assertDatabaseIdentity(database, expectedName) {
  const pool = new Pool({ ...database, max: 1, connectionTimeoutMillis: 5000 });
  try {
    const result = await pool.query(`
      SELECT current_database() AS database_name,
             current_user AS database_user,
             host(inet_server_addr()) AS server_address
    `);
    const identity = result.rows[0];
    if (
      identity.database_name !== expectedName
      || identity.database_user !== database.user
      || !['127.0.0.1', '::1'].includes(identity.server_address)
    ) {
      fail('Refusing restore drill: connected PostgreSQL identity is not the expected loopback test database.');
    }
    return identity;
  } finally {
    await pool.end();
  }
}

async function assertDatabaseEmpty(databaseName) {
  const pool = new Pool({ ...getDatabaseConfig(databaseName), max: 1 });
  try {
    const result = await pool.query(`
      SELECT COUNT(*)::int AS tables
      FROM information_schema.tables
      WHERE table_type = 'BASE TABLE'
        AND table_schema NOT IN ('pg_catalog', 'information_schema')
    `);
    if (result.rows[0].tables !== 0) {
      fail('Restore drill target is not empty; refusing to restore into it.');
    }
  } finally {
    await pool.end();
  }
}

async function restoreDrill() {
  const source = configureIsolatedDrillDatabase();
  const identity = await assertDatabaseIdentity(source, source.database);
  const backendRoot = path.resolve(__dirname, '..');
  if (isWithin(backendRoot, path.resolve(backupDir))) {
    fail('Set BACKUP_DIR to a temporary directory outside the repository for restore drills.');
  }
  const drillName = `gravityhub_restore_drill_${crypto.randomBytes(6).toString('hex')}`;
  const admin = new Pool({ ...getDatabaseConfig('postgres'), max: 1, connectionTimeoutMillis: 5000 });
  let file;
  let targetCreated = false;
  try {
    file = backup({ includeOffsite: false });
    verifyChecksum(file);
    await admin.query(`CREATE DATABASE "${drillName}"`);
    targetCreated = true;
    await assertDatabaseEmpty(drillName);
    postgresRestore(file, drillName, { clean: false });
    const [sourceData, restoredData] = await Promise.all([
      databaseFingerprints(source.database),
      databaseFingerprints(drillName),
    ]);
    const verification = Object.fromEntries(DRILL_TABLES.map(({ label }) => {
      const sourceTable = sourceData[label];
      const restoredTable = restoredData[label];
      const matched = sourceTable.row_count === restoredTable.row_count
        && sourceTable.digest === restoredTable.digest;
      return [label, { rows: sourceTable.row_count, matched }];
    }));
    const matched = Object.values(verification).every((table) => table.matched);
    console.log(JSON.stringify({
      sourceDatabase: identity.database_name,
      sourceAddress: identity.server_address,
      restoredDatabase: drillName,
      backupChecksumVerified: true,
      tables: verification,
      matched,
    }, null, 2));
    if (!matched) throw new Error('Restore drill content fingerprints did not match the source database.');
    console.log('Restore drill passed.');
  } finally {
    try {
      if (targetCreated) await admin.query(`DROP DATABASE IF EXISTS "${drillName}" WITH (FORCE)`);
    } finally {
      await admin.end();
      if (file && fs.existsSync(file)) fs.rmSync(file, { force: true });
      if (file && fs.existsSync(`${file}.sha256`)) fs.rmSync(`${file}.sha256`, { force: true });
    }
  }
}

async function main() {
  if (command === 'backup') return backup();
  if (command === 'restore') return restore();
  if (command === 'restore-drill') return restoreDrill();
  fail('Usage: node scripts/backup_restore.js backup | restore <file> | restore-drill');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || 'Backup operation failed.');
    process.exitCode = 1;
  });
}
