# Design and contracts

## Proposal

A sales analyst needs repeatable paid-revenue reports after order corrections. The operator needs to see why a batch failed and recover without losing the last good result. The first release accepts small sales extracts in a trusted local environment. An upload may replace all current rows only after a user chooses that action. A rejected batch must leave the current snapshot readable.

## Architecture

```mermaid
flowchart LR
    Analyst --> Web[React + Nginx]
    Web --> API[FastAPI]
    API -->|users, ACL, run state| DB[(MySQL cloudlake)]
    API -->|original bytes| S3[(S3 compatible storage)]
    DB -->|queued run| Worker[Python worker]
    Worker -->|fetch original| S3
    Worker --> Quality[Validate and type with PyArrow]
    Quality --> Ice[PyIceberg]
    Ice -->|catalog pointer| Cat[(MySQL iceberg)]
    Ice -->|Parquet, manifests and metadata| S3
    API -->|load or edit table| Ice
    Ice -->|selected snapshot as Arrow| Duck[DuckDB]
    Duck -->|rows and aggregates| API
```

The SQL catalog resolves sales.orders_ID to current Iceberg metadata. Metadata references manifests and Parquet files in the warehouse. This uses PyIceberg SqlCatalog with the MySQL SQLAlchemy driver, tested here with one worker. It avoids a separate catalog server. A multi-engine installation should evaluate a REST catalog or Glue and test commit conflicts. Catalog and application schemas share a development MySQL instance and principal. Separate principals before hosting.

## Entity relationships

```mermaid
erDiagram
    USERS ||--o{ DATASETS : owns
    USERS ||--o{ RUNS : initiates
    DATASETS ||--o{ RUNS : receives
    USERS ||--o{ EVENTS : produces
    USERS {
      int id PK
      string name UK
      text password_hash
      string role
      json settings
    }
    DATASETS {
      int id PK
      int owner FK
      string name
      string source
      json config
    }
    RUNS {
      int id PK
      int dataset FK
      int actor FK
      string path
      string filename
      string status
      json report
      string snapshot
      text error
      datetime updated
    }
    EVENTS {
      int id PK
      int actor FK
      text message
    }
```

All entities have a UTC created timestamp. The users.password column contains an Argon2 hash. Role permissions are defined in the API. Dataset configuration holds shared and allow_extra. A run combines upload history, execution state and quality results. Retry reuses that run and records an event. Iceberg owns its catalog tables. Snapshot IDs are strings across JSON to preserve 64-bit precision.

## HTTP API

Use /api as prefix. Register or login with name and password. Send the returned JWT as a Bearer token via Swagger Authorize. Tokens last three hours and role checks consult MySQL. Signing out clears the browser session. Already issued tokens remain valid until expiration.

| Method and route | Contract |
|---|---|
| POST /register, /login | Credentials to token and public user |
| GET /users, PATCH /users/{id}?role=editor | Admin lists accounts and changes other roles |
| GET /datasets, GET /datasets/{id} | Visible datasets, runs, reports, table and snapshots |
| PATCH /datasets/{id} | JSON shared and allow_extra booleans |
| GET /sample, POST /demo | Public synthetic CSV or authenticated sample ingestion |
| POST /preview | Multipart file to inferred input mapping and five accepted rows |
| POST /uploads | Multipart file with optional dataset ID to queued run |
| POST /retry/{rid} | Retry latest failed or long-running job after operator review |
| POST /datasets/{id}/query | JSON sql and optional snapshot string to up to 250 rows |
| GET /datasets/{id}/analytics | Optional snapshot parameter to city, product and monthly revenue |
| POST /datasets/{id}/orders/update or /delete | JSON order_id and amount for update, order_id for delete |
| GET /events, POST /feedback | Latest 100 visible events and a short note for review |
| GET /health outside /api | MySQL and object storage reachability |

Viewers read shared data or their own. Editors write their own datasets and admins can manage all. Samples start shared, user uploads private. Do not put private data into shared datasets. One logical table per dataset in a fixed sales namespace. No arbitrary DDL or general-purpose namespace administration. SQL uses one orders relation, selected aggregates and expressions. Joins, external access and multiple statements are excluded. This constraint is intended for trusted users. Avoid exposing the query service publicly.

## Data contract and failure boundaries

Use a UTF-8 CSV with headers or a JSON array of flat objects. Match the sample's nine lowercase fields. Amount is positive decimal with up to two fractional digits, quantity a positive integer up to one million, date ISO calendar format, status Paid, Pending or Refunded. Required fields cannot be empty. First valid order ID wins within each batch. Additional lowercase identifier fields are stored as text when enabled. Core types follow the sales contract. There is no general-purpose type inference. Validation reports include the first 30 issues. No rows are silently imputed.

Raw bytes land under raw/{dataset ID}/{random key}. Each accepted replacement writes a complete new logical version. PyIceberg generates its own Parquet, manifest and metadata objects under warehouse. Run IDs in snapshot summaries help recover after a worker exits between a commit and a MySQL status update. The two databases and S3 do not share a distributed transaction. Orphan raw objects, partial initial tables and concurrency conflicts require operator review. Never race an upload against a manual edit. Historical queries select a snapshot for rows, while quality statistics describe the latest upload.

## Next engineering steps

Freeze migration definitions before model changes, add separate per-attempt records, bound parser memory with streaming batches, enforce one active writer per dataset, expire snapshots under an approved retention policy and isolate query execution with deadlines. Test multi-user conflicts, restore and S3 before any public pilot.
