# CloudLake

**A sales lakehouse with Apache Iceberg, Amazon S3 and DuckDB**

[**Open the six-screen workspace ↗**](https://phaneendra-2006.github.io/cloudlake/) · [Architecture and ER diagram](docs/design.md) · [Test results](evidence/report.md) · [Run locally](#run-locally)

What happens to a revenue report when someone corrects an order after the month closes? CloudLake lets an analyst query the original and corrected versions of the same dataset. A separate ingestion worker validates each batch before publishing it, so a bad replacement leaves the last successful snapshot available.

[![CloudLake workspace showing six sections and sales analytics](evidence/workspace.png)](https://phaneendra-2006.github.io/cloudlake/)

**Try the workspace.** Run the starter query in **SQL workspace**. In **Snapshots**, change `ORD-1001` to ₹999 and confirm. **Overview** now shows ₹253,805. Choose **v1** to see the original ₹253,055. In **Data & quality**, download the CSV template and import it to inspect rejected rows. Review **Operations** and try a role change under **Access**.

The [public workspace](https://phaneendra-2006.github.io/cloudlake/) uses the same React screens with browser-local SQLite, in-memory versions and simulated access controls. Reloading resets changes. Only use sample data. The [AWS CloudFront dashboard](https://d25wsfjm6sj6ic.cloudfront.net/) is a separate, lightweight sales replay.

Run the full stack below for FastAPI authentication, server-side permissions, DuckDB queries and persistent Iceberg commits on local object storage or private Amazon S3. For the Pages build, run `npm ci` and `npm run build -- --mode portfolio --base /cloudlake/` in `frontend`, then copy `backend/sales.csv` into `frontend/dist` as the example download. The published files live on the `gh-pages` branch.

## Architecture

```mermaid
flowchart TD
    UI["React + TypeScript · Nginx"] --> API["FastAPI · JWT and role checks"]
    API -->|Original CSV or JSON| Raw["Raw objects"]
    API -->|Queue job| Jobs[("MySQL · users, datasets and runs")]
    Jobs -->|Claim job| Worker["Python worker · PyArrow validation"]
    Raw --> Worker
    Worker -->|Quality report and status| Jobs
    Worker -->|Accepted rows| Ice["PyIceberg"]
    API -->|Select snapshot or edit order| Ice
    Ice <-->|Metadata pointer| Catalog[("MySQL · Iceberg SQL catalog")]
    Ice <-->|Read and commit| Files["Parquet, manifests and snapshots"]
    Ice -->|Arrow table| Duck["DuckDB · restricted SELECT"]
    Duck -->|Results| API
    subgraph Storage["Amazon S3 or local SeaweedFS"]
        Raw
        Files
    end
```

| Component | Responsibility |
| --- | --- |
| [Frontend](frontend/src/) | React, TypeScript, Tailwind CSS and Recharts for uploads, quality reports, queries and snapshot navigation |
| [API](backend/main.py) | Authentication, dataset ownership, sharing, permissions and run history |
| [Ingestion](backend/worker.py) | Claims queued jobs, reads originals and records success or failure in MySQL |
| [Validation](backend/quality.py) | Checks the sales schema, separates invalid rows and duplicates, and builds typed Arrow tables |
| [Lakehouse](backend/lake.py) | Manages Iceberg versions, reads historical rows and runs bounded DuckDB analytics |

The application and catalog have separate MySQL schemas. The analytical rows live in object storage. See the [API contracts and data model](docs/design.md) for access rules, replacement semantics and failure boundaries.

## Run locally

Install Docker Desktop with Linux containers and Docker Compose. The local stack needs no AWS account.

```sh
git clone https://github.com/Phaneendra-2006/cloudlake.git
cd cloudlake
```

**Windows PowerShell**

```powershell
./setup.ps1
```

**Linux or macOS** with OpenSSL, from a fresh checkout

```sh
umask 077
if [ ! -f .env ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      *=) printf '%s%s\n' "$line" "$(openssl rand -hex 32)" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < .env.example > .env
fi
docker compose up -d --build
```

1. Check `docker compose ps` and wait for MySQL and the API to become healthy.
2. Open [CloudLake](http://localhost:8228), create the first administrator account and choose **Load sample sales**. Later accounts start as viewers.
3. In **SQL workspace**, run the query below. In **Snapshots**, update order `ORD-1001` to 999 and run the query against the latest and original versions.

```sql
SELECT city, SUM(amount) AS paid_revenue
FROM orders
WHERE payment_status = 'Paid'
GROUP BY city
ORDER BY paid_revenue DESC;
```

[Swagger UI](http://localhost:8228/docs) · [Health check](http://localhost:8228/health) · [Sample CSV](backend/sales.csv) · [Schema evolution JSON](backend/evolution.json) · [Five-minute walkthrough](docs/walkthrough.md)

Use `docker compose stop` to pause the services and `docker compose up -d` to restart them. Keep the generated secrets and database volumes together. The optional [AWS setup](docs/aws.md) uses a separate MySQL volume and temporary S3 credentials. AWS storage and requests can incur charges.

## Verification

| Check | Observed result |
| --- | --- |
| Ingestion | 124 input rows, 120 accepted, 2 invalid and 2 duplicates. One invalid row had a missing city. |
| Revenue reconciliation | The Parquet baseline and Iceberg both returned ₹253,055 from 95 paid orders. |
| Time travel | The original order remained ₹249 after a ₹999 correction and a later delete. |
| Schema change and recovery | A JSON replacement added a text column. A malformed follow-up failed without replacing the last good data. |
| Local volume exercise | Validated and wrote 10,000 synthetic rows to in-memory Parquet in 123 ms in one run. |

Iceberg reads were slower than the in-memory Parquet baseline in the small local benchmark. The benefit was version history and reproducibility. The [test report](evidence/report.md) gives the timings, storage differences and reproduction steps.

```sh
docker compose exec -T api python -m pytest -q
docker compose exec -T api python monitor.py
```

## Application screenshots

These captures show the authenticated application. The public workspace opens the same screens in demo mode.

| S3-backed sales dashboard | SQL workspace |
| --- | --- |
| [![Sales dashboard with Amazon S3 storage and quality metrics](evidence/aws-overview.png)](evidence/aws-overview.png) | [![DuckDB results grouped by city](evidence/query.png)](evidence/query.png) |

## Operating boundaries

The full stack targets a trusted environment with a single worker and sales files up to 10 MiB. Uploads replace a dataset in full after validation. SQL is restricted to one authorized table and at most 250 result rows. Keep the registration endpoint and database private. Before hosting the backend publicly, replace first-user enrollment, isolate query workloads and rehearse backup restoration.

[Operations and recovery](docs/runbook.md) · [S3 deployment](docs/aws.md) · [Workspace demo adapter](frontend/src/sandbox.ts) · [CloudFront source](portfolio/index.html)
