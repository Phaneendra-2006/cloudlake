# CloudLake S3 workspace

The cloud configuration uses an independent local MySQL volume and a dedicated AWS general-purpose S3 bucket. Only storage is remote. The local-only project on port 8228 remains available. No existing uploads are migrated.

## Access

Use a dedicated private bucket in us-east-1 with encryption and all public-access blocks enabled. Replace both the bucket placeholder and example account ID in the policy before applying it. It excludes bucket creation and bucket deletion. For another deployment, an administrator provisions the bucket first and adapts infra/cloudlake-policy.json with the new account and bucket. The provision command requires a separately authorized identity for initial creation. Never publish an AWS key. Use synthetic records only until access and retention are reviewed.

The launcher uses the host SDK credential chain for the named profile and requests a 12-hour STS GetFederationToken session with a narrower S3 policy for the two backend containers. This path requires an IAM user eligible for federation. A browser or role session cannot call GetFederationToken. For a role-based deployment use a dedicated workload role. Do not pass administrator credentials to Docker. Local Docker administrators can inspect the temporary environment. The ignored .env.s3 holds separate random MySQL and JWT secrets. Retain it with the database volume.

## Commands

From this directory's parent, with Docker Desktop and uv installed, run each stage only after the previous stage succeeds.

```powershell
$env:CLOUDLAKE_BUCKET = "cloudlake-228-your-unique-suffix"  # Replace with your bucket name
uv run --with boto3 aws_stack.py build
uv run --with boto3 aws_stack.py verify
uv run --with boto3 aws_stack.py start
uv run --with boto3 aws_stack.py status
```

Open http://127.0.0.1:8229 and create the first account. The first account is the administrator. Load the sample, inspect the ingestion status, query the orders and compare two versions. Run the following read-only check to inspect S3 evidence.

```powershell
uv run --with boto3 aws_stack.py verify
```

Expect all four public access blocks, default encryption, at least one original object, Parquet data and Iceberg metadata after a successful upload. Verify the sample sum of 253055 and the historical amount 249 in the interface. Do not report AWS acceptance based on the Docker image build alone.

Start again before session expiry when jobs are idle to replace the temporary credentials. A Docker restart alone cannot renew them. Keep Docker Desktop running. Workbench can connect to 127.0.0.1 port 3329 using lake and the DB_PASSWORD from .env.s3. Stop the S3 stack when idle to avoid ongoing health requests.

```powershell
uv run --with boto3 aws_stack.py stop
```

Stopping compute preserves the bucket, historical objects and MySQL data. Storage remains billable. Check AWS billing for storage, requests and outbound data. Preserve catalog backups alongside the S3 objects. Cleanup is a separate destructive operation requiring review. Never delete individual warehouse objects manually. The optional test action creates QA accounts, writes sample data and deliberately fails a replacement. Use it only with disposable data.
