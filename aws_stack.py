"""Launch the S3 workspace using a short-lived, bucket-specific STS session."""

import argparse
import json
import os
import secrets
import subprocess
from pathlib import Path
import boto3

os.chdir(Path(__file__).resolve().parent)
parser = argparse.ArgumentParser()
parser.add_argument(
    "action",
    choices=["start", "stop", "test", "status", "build", "provision", "verify"],
)
parser.add_argument("--bucket", default=os.getenv("CLOUDLAKE_BUCKET"))
parser.add_argument("--region", default="us-east-1")
parser.add_argument("--profile", default="default")
parser.add_argument("--role-arn", help="Approved workload role for a browser session")
args = parser.parse_args()
env = dict(
    os.environ,
    LAKE_BUCKET=args.bucket or "unused",
    LAKE_REGION=args.region,
    LAKE_KEY="unused",
    LAKE_SECRET="unused",
    LAKE_TOKEN="unused",
)


def compose(*command):
    subprocess.run(
        [
            "docker",
            "compose",
            "--env-file",
            ".env.s3",
            "-f",
            "compose.aws.yaml",
            *command,
        ],
        env=env,
        check=True,
    )


if not Path(".env.s3").exists():
    with open(".env.s3", "x", encoding="ascii") as f:
        for name in ("DB_PASSWORD", "ROOT_PASSWORD", "JWT_SECRET"):
            print(name + "=" + secrets.token_hex(32), file=f)

if args.action in ("start", "provision", "verify"):
    if not args.bucket or not args.bucket.startswith("cloudlake-228-"):
        parser.error(
            "Supply --bucket cloudlake-228-... for the dedicated project bucket"
        )
    sdk = boto3.Session(profile_name=args.profile, region_name=args.region)
    sts = sdk.client("sts")
    identity = sts.get_caller_identity()
    s3 = sdk.client("s3")
    if args.action == "provision":
        if args.region != "us-east-1":
            parser.error("Provisioning is configured for us-east-1")
        try:
            s3.head_bucket(Bucket=args.bucket, ExpectedBucketOwner=identity["Account"])
        except s3.exceptions.ClientError as e:
            if e.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                raise
            s3.create_bucket(Bucket=args.bucket)
    s3.head_bucket(Bucket=args.bucket, ExpectedBucketOwner=identity["Account"])
    if args.action in ("verify", "provision"):
        block = s3.get_public_access_block(Bucket=args.bucket)[
            "PublicAccessBlockConfiguration"
        ]
        if len(block) != 4 or not all(block.values()):
            raise RuntimeError("Check Block Public Access settings before continuing")
        rules = s3.get_bucket_encryption(Bucket=args.bucket)[
            "ServerSideEncryptionConfiguration"
        ]["Rules"]
        print(
            "All public access blocks enabled. Encryption:",
            rules[0]["ApplyServerSideEncryptionByDefault"]["SSEAlgorithm"],
        )
        counts = {"raw": 0, "parquet": 0, "metadata": 0}
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=args.bucket):
            for obj in page.get("Contents", []):
                k = obj["Key"]
                if k.startswith("raw/"):
                    counts["raw"] += 1
                elif k.endswith(".parquet"):
                    counts["parquet"] += 1
                elif "/metadata/" in k:
                    counts["metadata"] += 1
        print(counts)
        raise SystemExit(0)
    arn = "arn:aws:s3:::" + args.bucket
    policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": [
                    "s3:ListBucket",
                    "s3:GetBucketLocation",
                    "s3:ListBucketMultipartUploads",
                ],
                "Resource": arn,
            },
            {
                "Effect": "Allow",
                "Action": [
                    "s3:GetObject",
                    "s3:PutObject",
                    "s3:DeleteObject",
                    "s3:AbortMultipartUpload",
                    "s3:ListMultipartUploadParts",
                ],
                "Resource": [arn + "/raw/*", arn + "/warehouse/*"],
            },
        ],
    }
    if args.role_arn:
        creds = sts.assume_role(
            RoleArn=args.role_arn, RoleSessionName="CloudLake228",
            DurationSeconds=3600, Policy=json.dumps(policy)
        )["Credentials"]
    else:
        creds = sts.get_federation_token(
            Name="CloudLake228", DurationSeconds=43200, Policy=json.dumps(policy)
        )["Credentials"]
    env.update(
        LAKE_KEY=creds["AccessKeyId"],
        LAKE_SECRET=creds["SecretAccessKey"],
        LAKE_TOKEN=creds["SessionToken"],
    )
    print("Session expires", creds["Expiration"], flush=True)
    compose("up", "-d", "--build", "--wait", "--wait-timeout", "200")
    compose("restart", "web")
elif args.action == "test":
    compose("exec", "-T", "api", "python", "-m", "pytest", "-q")
    compose("exec", "-T", "api", "python", "check.py")
elif args.action == "build":
    compose("build", "api", "web")
elif args.action == "stop":
    compose("stop")
else:
    compose("ps")
