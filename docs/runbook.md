# Local deployment and recovery

## Daily checks

Start Docker Desktop. From the repository root run these commands with your local .env present.

```powershell
docker compose up -d
docker compose ps
Invoke-RestMethod http://127.0.0.1:8228/health
docker compose exec -T api python monitor.py
docker compose logs --tail 80 worker api
```

Expect five running services, API and MySQL healthy, ready from health and an empty alerts array in a clean workspace. The monitor exits nonzero for dependency errors, a latest failed job, or queued/running jobs older than ten minutes. It is an on-demand check. For active alerting connect the exit status to a scheduled supervisor and an approved notification channel. No external notification is configured. Review feedback in Operations. Avoid personal data or credentials in feedback. Redact exception traces before sharing.

## Incidents

| Symptom | Operator response |
|---|---|
| Port busy | Stop the other test Compose project or adjust the host side of 8228 and 3328. Leave MySQL80 on 3306 alone |
| API waits on database | Inspect mysql logs. Check .env matches the original volume secrets. Never regenerate .env for an existing database |
| Blank sample dashboard | Check Operations and worker logs. A new job may still be queued. Refresh after completion |
| Failed validation | Compare CSV headers to sales.csv and check numeric, date and status fields. Submit a corrected replacement. Retrying the same bad bytes repeats the failure |
| Worker stopped mid-commit | Pause new writes. Match the run ID against snapshot summaries. Confirm no active worker is processing it. Restart the worker, wait ten minutes from last update and retry the latest stalled job. Review resulting counts before resuming |
| Wrong upload or edit | Switch to the previous snapshot for investigation. Confirm expected totals. Re-upload the verified prior raw file as a new replacement, or correct a single amount. Raw replays exclude subsequent manual edits. History selection itself does not roll back current data |
| Web returns 502 after API recreation | Confirm API health, then docker compose restart web to refresh the upstream address |
| Object storage unavailable | Stop writes, inspect store and API logs, check bucket and Docker disk. Preserve warehouse and catalog together. Do not manually delete data files |

## Backup and recovery rehearsal

1. Stop web, worker and API after all runs finish. Stop mysql and store for a consistent cold backup. Use Docker Desktop Volumes to export both cloudlake_db and cloudlake_objects to protected storage. Save .env separately using encrypted secret storage. Record the image digests, source version, latest snapshot IDs and expected totals.
2. Restart the original services. Test recovery in an isolated project with separate ports and empty destination volumes. Restore both volume exports to the corresponding destination volumes before startup. Use the same service names, bucket name, credentials and image versions. Never import over live volumes.
3. Check health, sample totals and two historical reads. Compare latest run statuses with current snapshots. Resume writes only after review. Record elapsed downtime and the newest recovered run. Restore has not been rehearsed.
4. For a code rollback, stop writers, retain backups and use the previously tested image pair with its matching database schema. The initial Alembic migration deliberately blocks destructive downgrade. Never use compose down with volume removal as routine cleanup.

## AWS operation

Follow the [S3 deployment guide](aws.md) for the separate AWS workspace, session renewal and billing considerations.

Before exposing any service beyond localhost, replace first-account bootstrap and open registration with managed enrollment, add TLS, request throttling and query isolation, restrict service credentials, configure storage authentication, pin dependency and image versions and review access logs. The current Compose environment shares development secrets across backend services. Do not use real customer data.
