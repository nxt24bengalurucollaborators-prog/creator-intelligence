"""Audit log (owned by Dev 5). In memory + CSV now; DynamoDB later (see README)."""
import csv
import io
from datetime import datetime


class AuditLog:
    def __init__(self):
        self.rows: list[dict] = []

    def add(self, actor: str, event: str, detail: str) -> None:
        self.rows.append({"time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                          "actor": actor, "event": event, "detail": detail})

    def to_csv(self) -> str:
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=["time", "actor", "event", "detail"])
        w.writeheader()
        w.writerows(self.rows)
        return buf.getvalue()
