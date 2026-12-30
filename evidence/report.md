# Verification report · local Docker Desktop

## AWS S3 integration follow-up

The hybrid deployment uses S3 in us-east-1, local Docker compute and a separate MySQL catalog. All four public access blocks were true and default encryption was AES256. A separate AWS ListObjectsV2 check counted 38 objects totaling 145,096 bytes after the demonstration. These comprised five raw uploads, six Parquet files, eight metadata JSON files and nineteen Avro files.

The API test verified editor access, forbidden admin access, CSV preview, upload, paid analytics, the 249 to 999 correction, time travel, delete, JSON schema evolution and failure isolation. Dataset 1 began at snapshot 7031224595775696145. The update created 3083966251126674432. The extra column appeared at 2031113849955024061. After a deliberately malformed file, the original input was republished as 4333026063261963522. Paid revenue returned to 253055. Dataset 2 is the shared synthetic sample with 120 valid rows at snapshot 4441413633746573235. The generated QA account was demoted to viewer. The first administrator ID remains available.

## Post-deployment verification · 30 December 2026

Compose recreated the API, worker and web containers against the existing MySQL database and S3 bucket. The initial deployment lacked a worker readiness check. The revised deployment passed Compose wait and a web restart. MySQL, API and worker reported healthy. The worker heartbeat was 0.62 seconds old at inspection. The monitor returned an empty alerts list. All five baseline tests passed. The web proxy returned ready from /health and exposed 17 OpenAPI paths.

Chrome signed in through the normal login form with a disposable viewer. It verified Amazon S3 in us-east-1, ₹253,055 in paid revenue, a SQL count of 120 and the sample snapshot ID. The viewer was removed and the administrator slot remained open. [Live S3 dashboard screenshot](aws-overview.png)

After redeployment the original, edited and current versions of dataset 1 each returned 120 rows. ORD-1001 returned 249, 999 and 249 respectively. S3 verification returned five raw files, six Parquet files and 27 metadata objects with public access blocked and AES256 encryption. This was a persistence check on existing data. No new batch was published during this restart check. MySQL remained running. The timing results below belong to the local-only baseline.

## Observed results

| Exercise | Result |
|---|---|
| Python baseline suite | Five tests passed. CSV to Parquet, JSON acceptance, empty and invalid inputs |
| Synthetic sales batch | 124 total, 120 accepted, two invalid, two duplicates, one missing cell |
| Real MySQL and object store | Alembic upgrade, PyIceberg SQL catalog, SeaweedFS S3 writes and snapshot scans succeeded |
| API access | Editor login succeeded and admin-only user list returned 403 |
| Order correction | ORD-1001 changed from 249 to 999. Original snapshot returned 249 and latest delete removed the row |
| Replacement | Additional text column channel returned online from JSON. Malformed subsequent CSV failed. Previous channel still returned online |
| Chrome | Account creation, sample action, sales dashboard, query result, snapshot table and visible operation record passed |
| Volume exercise | 10,000 synthetic unique rows validated and written to in-memory Parquet in 123 ms in one run |

## Measured reads

20 reads per path with four threads. Each executed the same aggregate on 120 accepted orders. Median and nearest-rank p95 are wall-clock milliseconds per request inside the backend container. The baseline reads an already prepared in-memory Parquet buffer. Iceberg loads the table through MySQL and reads files from the local S3 service. This includes different storage costs. It is a workflow comparison, not a controlled table-format microbenchmark.

| Path | Paid INR | Median ms | p95 ms |
|---|---:|---:|---:|
| Plain Parquet | 253055.00 | 59.00 | 204.29 |
| Iceberg | 253055.00 | 133.93 | 759.69 |

The advanced path was slower in this small run. Its added value here is reproducible history and managed changes. No cloud throughput, cost savings or large-scale performance claims follow from these numbers.

## Selected trace

In the live API exercise, dataset 2 run 2 committed snapshot 2170698351484132818. It produced January–June totals of 27924, 53689, 34439, 48993, 43713 and 44297. After edits, run 3 committed 4018484599536408257. Run 4 failed input validation and recorded no snapshot. IDs belong to the isolated test stack.

One early SQL read failed because DuckDB 2.0.1 used to_arrow_table. The adapter was corrected and the live exercise passed on rerun. The first browser test matched a hidden dataset option. Scoping the check to a table cell fixed the test. Chrome screenshots show an isolated QA account. The feedback form and a chart animation adjustment were added after the main browser exercise.

[Sign-in](signin.png) · [Dashboard](overview.png) · [SQL result](query.png)

## Reproduction

Run from the repository root. Use a disposable local stack for write tests. Stop any other CloudLake instance first because host ports are shared. Create .env via setup.ps1 once. Keep development and QA volumes separate by specifying the project name for every command.

```powershell
docker compose -p review228 up -d --build
docker compose -p review228 exec -T api python -m pytest -q
npm install --prefix evidence --no-save playwright
node evidence/browser.cjs
docker compose -p review228 exec -T api python measure.py 1
docker compose -p review228 exec -T api python check.py
docker compose -p review228 stop
```

The browser test expects Chrome and a fresh database. It creates a random first administrator for testing, writes screenshots and ingests the sample as dataset 1. check.py creates a generated editor and private test records. It intentionally leaves one failed job. These exercises are unsuitable for a shared database. The measured reference used the original unedited 120-row dataset. Results depend on host load. Browser runs do not cover every control. The local benchmark excludes AWS network latency. Backup restoration, public backend hosting and sustained soak testing remain unverified.
