import time, json, traceback
from db import Session, Run, Dataset, Event
from quality import validate
import lake


def run_once():
    with Session() as db:
        job = (
            db.query(Run)
            .filter_by(status="queued")
            .order_by(Run.id)
            .with_for_update(skip_locked=True)
            .first()
        )
        if not job:
            return
        job.status = "running"
        db.commit()
        try:
            raw = lake.s3.get_object(Bucket=lake.bucket, Key=job.path)["Body"].read()
            data, job.report = validate(
                raw,
                job.filename,
                db.get(Dataset, job.dataset).config.get("allow_extra", True),
            )
            db.commit()
            if not data.num_rows:
                raise ValueError("No valid rows")
            job.snapshot = lake.commit(job.dataset, job.id, data)
            job.status = "complete"
        except Exception as exc:
            traceback.print_exc()
            job.status = "failed"
            job.error = (
                str(exc)[:150] if type(exc) == ValueError else type(exc).__name__
            )
        db.add(Event(actor=job.actor, message=f"Run {job.id} {job.status}"))
        db.commit()
        print(
            json.dumps({"run": job.id, "status": job.status, "snapshot": job.snapshot}),
            flush=True,
        )


if __name__ == "__main__":
    from pathlib import Path

    while True:
        Path("/tmp/cloudlake-worker").touch()
        run_once()
        time.sleep(1)
