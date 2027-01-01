const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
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

function run(name, args, env = process.env) {
  const result = spawnSync(name, args, { env, stdio: 'inherit' });
  if (result.error) fail(`${name} unavailable: ${result.error.message}`);
  if (result.status !== 0) fail(`${name} failed with exit code ${result.status}`);
}

function postgresBackup(file) {
  const db = config();
  const env = { ...process.env, PGPASSWORD: db.password || '' };
  run('pg_dump', [
    '-h', db.host,
    '-p', String(db.port),
    '-U', db.user,
    '-d', db.database,
    '-F', 'c',
    '-f', file,
  ], env);
}

function postgresRestore(file) {
  const db = config();
  const env = { ...process.env, PGPASSWORD: db.password || '' };
  run('pg_restore', [
    '-h', db.host,
    '-p', String(db.port),
    '-U', db.user,
    '-d', db.database,
    '--clean',
    '--if-exists',
    '--no-owner',
    file,
  ], env);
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
  const file = path.join(backupDir, `gravityhub-${stamp}.${process.env.DATABASE_URL ? 'sqlite' : 'dump'}`);
  if (process.env.DATABASE_URL && /^sqlite:|^file:/i.test(process.env.DATABASE_URL)) {
    sqliteBackup(file);
  } else {
    postgresBackup(file);
  }
  console.log(file);
}

function restore() {
  if (!restoreFile || !fs.existsSync(restoreFile)) fail('Restore file not found.');
  if (process.env.DATABASE_URL && /^sqlite:|^file:/i.test(process.env.DATABASE_URL)) {
    sqliteRestore(restoreFile);
  } else {
    postgresRestore(restoreFile);
  }
  console.log('Restore complete.');
}

if (command === 'backup') backup();
else if (command === 'restore') restore();
else fail('Usage: node scripts/backup_restore.js backup | restore <file>');
