"""Return a non-zero exit code on an unhealthy local deployment."""
import json, sys, urllib.request
from db import Session, Run, Dataset, now

urllib.request.urlopen("http://localhost:8000/health", timeout=5).close()
alerts = []
with Session() as db:
    for d in db.query(Dataset):
        r = db.query(Run).filter_by(dataset=d.id).order_by(Run.id.desc()).first()
        if r and (r.status == "failed" or
                  (r.status in ("running", "queued") and (now()-r.updated).total_seconds()>600)):
            alerts.append({"dataset": d.id, "run": r.id, "status": r.status})
print(json.dumps({"alerts":alerts}))
sys.exit(int(bool(alerts)))
