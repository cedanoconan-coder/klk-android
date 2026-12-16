#!/usr/bin/env python3
"""Read-only Firestore access check for KLK; run in Google Cloud Shell.
Prints aggregate counts only. Never prints credentials or document contents.
"""
import datetime as dt
import json
import subprocess
import urllib.request
import urllib.error

PROJECT = "klk-familia"
URL = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents:runAggregationQuery"

def payload(collection, cutoff):
    if collection not in ("statuses", "restrictedStatuses"):
        raise ValueError("Unexpected collection")
    return {"structuredAggregationQuery": {
        "structuredQuery": {"from": [{"collectionId": collection}],
            "where": {"fieldFilter": {"field": {"fieldPath": "expiresAt"},
                "op": "LESS_THAN_OR_EQUAL", "value": {"timestampValue": cutoff}}}},
        "aggregations": [{"alias": "expired", "count": {}}]}}

def parse_count(rows):
    counts = [r["result"]["aggregateFields"]["expired"]["integerValue"]
              for r in rows if "result" in r]
    if len(counts) != 1:
        raise ValueError("Missing or ambiguous aggregate result")
    return int(counts[0])

def main():
    cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=48)).isoformat(timespec="seconds").replace("+00:00", "Z")
    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    counts = {}
    for collection in ("statuses", "restrictedStatuses"):
        request = urllib.request.Request(URL,
            data=json.dumps(payload(collection, cutoff)).encode(),
            headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
            method="POST")
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                counts[collection] = parse_count(json.load(response))
        except urllib.error.HTTPError as error:
            raise SystemExit(f"Read test aborted: HTTP {error.code} ({collection}). No data changed.")
    print(json.dumps({"project": PROJECT, "cutoffUtc": cutoff, "expiredCounts": counts, "deleted": 0}))

if __name__ == "__main__":
    main()
