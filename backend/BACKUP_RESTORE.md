# GravityHub backup and restore

This procedure backs up the shared PostgreSQL database used by the customer app, partner app, website, and Superadmin console.

## Requirements

- PostgreSQL client tools: `pg_dump` and `pg_restore`
- On Windows the scripts look in `C:\Program Files\PostgreSQL\18\bin` and `PG_BIN`
- Database settings come from `backend/.env` (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`)
- Optional offsite copy: set `BACKUP_OFFSITE_DIR` to a second folder or mounted drive

## Daily backup

```powershell
Set-Location backend
npm run backup
```

The Windows scheduled task in `scripts/daily-backup.ps1` runs the same command. Each dump writes:

- `backups/gravityhub-<timestamp>.dump`
- `backups/gravityhub-<timestamp>.dump.sha256`

If `BACKUP_OFFSITE_DIR` is set, both files are copied there.

## Restore onto a chosen database

Restore is destructive for the target database because it uses `--clean --if-exists`. Do not restore onto the live database unless you intend to replace it.

```powershell
node scripts/backup_restore.js restore backups\gravityhub-<timestamp>.dump
```

The restore command checks the SHA-256 sidecar when it is present.

## Safe restore drill

The drill never overwrites the live database. It:

1. Creates a fresh dump and checksum
2. Creates a disposable database
3. Restores into that database
4. Compares user, job, and migration counts
5. Drops the disposable database

```powershell
npm run backup:drill
```

## SQLite

SQLite backup/restore remains available only when `DATABASE_URL` is a SQLite URL. Production and local development use PostgreSQL.
