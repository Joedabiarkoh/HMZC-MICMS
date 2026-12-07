# Backups and restore procedure

## What is backed up

The backend (Railway service `hmzc-backend`) runs a backup about one minute
after each start and then every 24 hours (`app/main.py` `_backup_loop`,
`app/core/backup.py`). Each run uploads to the Railway bucket `hmzc-backups`:

| Object key                          | Contents                                   |
|-------------------------------------|--------------------------------------------|
| `database/hmzc_db_<UTC stamp>.dump` | `pg_dump -F c` (custom format) of the DB   |
| `photos/photos_<UTC stamp>.tar.gz`  | tar.gz of `/app/uploads/photos` (top folder `photos/`) |

Backups older than `BACKUP_RETENTION_DAYS` (default 30) are deleted
automatically. An admin can run one on demand: `POST /api/backup/run`.

| `documents/documents_<UTC stamp>.tar.gz` | `/app/uploads/attachments` (invoice and PO files) and `/app/uploads/supplier_boarding` (supplier forms), as top folders `attachments/` and `supplier_boarding/` |

Documents were added to the backup after the first version; earlier backups
contain only the database and photos.

## Before you restore

1. Decide what you are recovering from: a bad data change (restore into a
   scratch database first and copy rows back) or total loss (restore into the
   production database).
2. Take a fresh backup of the current state first if the database is still
   reachable (`POST /api/backup/run`), so a mistaken restore is reversible.
3. You need: `pg_restore` / `psql` version 18 (matches Railway Postgres 18),
   and the bucket credentials from the Railway dashboard
   (bucket `hmzc-backups` -> Credentials: endpoint, bucket name, access key,
   secret key). Never commit these.

## 1. Download a backup

Using the AWS CLI against the Railway bucket (path style is not needed; the
bucket uses virtual-host addressing):

```bash
export AWS_ACCESS_KEY_ID=...        # from the Railway bucket Credentials tab
export AWS_SECRET_ACCESS_KEY=...
export AWS_DEFAULT_REGION=auto
EP=https://t3.storageapi.dev        # endpoint shown in Railway
B=hmzc-backups-iyy8fkefcwyk         # bucket name shown in Railway

aws s3 ls s3://$B/database/ --endpoint-url $EP     # pick the newest good one
aws s3 cp s3://$B/database/hmzc_db_YYYY-MM-DD_HHMMSS.dump . --endpoint-url $EP
aws s3 cp s3://$B/photos/photos_YYYY-MM-DD_HHMMSS.tar.gz .  --endpoint-url $EP
```

Check the dump is readable before relying on it:

```bash
pg_restore --list hmzc_db_YYYY-MM-DD_HHMMSS.dump | head
```

## 2. Restore the database

### A. Practise or recover single records (safe: scratch database)

```bash
createdb hmzc_restore_test
pg_restore --no-owner --no-privileges -d hmzc_restore_test hmzc_db_YYYY-MM-DD_HHMMSS.dump
psql hmzc_restore_test -c "select count(*) from certificates;"
```

Compare counts with production, then copy needed rows across with
`psql`/`COPY`. Drop the scratch database afterwards.

### B. Full loss: restore into the production database

1. In Railway, stop the `hmzc-backend` service (or scale it to zero) so
   nothing writes during the restore.
2. Get the public connection URL of the Postgres service the backend uses
   (check the backend's `DATABASE_URL` reference to see which one:
   `Postgres` or `Postgres-P6S1`).
3. Restore, replacing existing objects:

```bash
pg_restore --clean --if-exists --no-owner --no-privileges \
  -d "<DATABASE_PUBLIC_URL>" hmzc_db_YYYY-MM-DD_HHMMSS.dump
```

4. Start the backend again. On startup it runs `alembic upgrade head`, which
   brings an older dump up to the current schema.
5. Verify: sign in, open a recent certificate, invoice and purchase order, and
   check `GET /api/health`.

## 3. Restore the photos

```bash
tar -xzf photos_YYYY-MM-DD_HHMMSS.tar.gz        # creates ./photos/
```

Copy the contents into the volume mounted at `/app/uploads/photos` on
`hmzc-backend` (for example with `railway ssh` / `railway run` into the
service, or by temporarily adding a one-off upload step). Keep the same
filenames: certificates refer to photos by name.

## 3b. Restore the documents

```bash
tar -xzf documents_YYYY-MM-DD_HHMMSS.tar.gz     # creates ./attachments/ and ./supplier_boarding/
```

Copy them into `/app/uploads/attachments` and `/app/uploads/supplier_boarding`
on the backend volume, keeping filenames (the database refers to them by
stored name).

## 4. Practise the drill

Do section 1, then 2A, at least once after setup and again every quarter. A
backup that has never been restored is not proven. Record the date and the
result below.

| Date | Backup file used | Restored OK? | Who |
|------|------------------|--------------|-----|
|      |                  |              |     |

## Other safety nets

Railway volume snapshots are separate from this and are configured per service
in the Railway dashboard. Check that the two Postgres services have a schedule
if you want a second layer.
