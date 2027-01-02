# GravityHub backup and restore

This procedure backs up the shared PostgreSQL database used by the customer app, partner app, website, and Superadmin console.

## Requirements

- PostgreSQL client tools: `pg_dump` and `pg_restore`
- On Windows the scripts look in `C:\Program Files\PostgreSQL\18\bin` and `PG_BIN`
- Database settings come from `backend/.env` (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`)
- Optional off-device copy: set `BACKUP_OFFSITE_DIR` to a reachable UNC share or cloud-synced destination on an independent account/device. A second local folder is not off-device storage.

## Daily backup

```powershell
Set-Location backend
npm run backup
```

The Windows scheduled task in `scripts/daily-backup.ps1` runs the same command. Each dump writes:

- `backups/gravityhub-<timestamp>.dump`
- `backups/gravityhub-<timestamp>.dump.sha256`

If `BACKUP_OFFSITE_DIR` is set, both files are copied there and the copied dump is checked against its SHA-256 sidecar. Copy failures return a nonzero result so the existing scheduled task does not report success. The scheduled task account must have write access to the configured destination.

## Restore onto a chosen database

Restore is destructive for the target database because it uses `--clean --if-exists`. Do not restore onto the live database unless you intend to replace it.

```powershell
node scripts/backup_restore.js restore backups\gravityhub-<timestamp>.dump
```

The restore command checks the SHA-256 sidecar when it is present.

## Safe restore drill

The drill requires explicit `MATRIX_TEST_DB_HOST`, `MATRIX_TEST_DB_PORT`, `MATRIX_TEST_DB_USER`, and `MATRIX_TEST_DB_NAME` settings for a dedicated loopback disposable database. It refuses non-loopback hosts and database names that do not identify the disposable route-matrix database. Set `BACKUP_DIR` to a temporary path outside the repository. The drill never uses the `.env` database as its source or restore target. It:

1. Creates a fresh dump and checksum
2. Creates a new, empty disposable database
3. Restores into that database
4. Verifies the checksum and compares full-row fingerprints for login users, jobs, chats, payments, and migration history
5. Drops the temporary restore database and removes the drill dump

```powershell
npm run backup:drill
```

## SQLite

SQLite backup/restore remains available only when `DATABASE_URL` is a SQLite URL. Production and local development use PostgreSQL.
