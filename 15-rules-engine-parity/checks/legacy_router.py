"""The old ticket router (Python 3, standard library only). Spoilers: read it after you are done.

How the data was made
---------------------
1. The rules file was written by hand, a seeded script wrote 1,500 synthetic tickets.
2. This program decided all of them:  python legacy_router.py rules.json tickets.json
3. 200 decisions became data/recorded.json: a random sample that was adjusted until every detail that
   the wiki page leaves open shows up in at least ten records. The other 1,300 decisions are the list
   "decisions" in recorded-full.json.
4. Then one field of three recorded tickets was replaced by "[redacted]". For these three the program
   gives another answer today than it gave for the recording.
5. The decisions under "otherRules" were made last, for the first 400 tickets of the final file and
   the short rules file that is stored next to them.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys

DEFAULT_QUEUE = "triage"


def load_rules(path):
    with open(path, encoding="utf-8") as handle:
        return {rule["id"]: rule for rule in json.load(handle)}


def in_pilot(rule, ticket):
    key = rule["id"] + ":" + ticket["id"]
    return int(hashlib.md5(key.encode("utf-8")).hexdigest(), 16) % 100 < rule["percent"]


def applies(rule, ticket):
    when = rule["when"]
    if when.get("products") and ticket["product"] not in when["products"]:
        return False
    if when.get("channels") and ticket["channel"] not in when["channels"]:
        return False
    if when.get("plans") and ticket["plan"] not in when["plans"]:
        return False
    if when.get("domains") and ticket["from"].split("@")[-1] not in when["domains"]:
        return False
    if when.get("tags") and not set(when["tags"]) & set(ticket["tags"]):
        return False
    if when.get("subject") and not re.match(when["subject"], ticket["subject"], re.IGNORECASE):
        return False
    if when.get("minWaitHours") and ticket["waitHours"] < when["minWaitHours"]:
        return False
    return "percent" not in rule or in_pilot(rule, ticket)


def route(ticket, rules):
    for rule in rules.values():
        if applies(rule, ticket):
            score = round(rule["score"] + rule["hourly"] * ticket["waitHours"])
            return {"queue": rule["queue"], "ruleId": rule["id"], "score": score}
    return {"queue": DEFAULT_QUEUE, "ruleId": None, "score": 0}


def main(rules_path, tickets_path):
    rules = load_rules(rules_path)
    with open(tickets_path, encoding="utf-8") as handle:
        for ticket in json.load(handle):
            print(json.dumps({"ticketId": ticket["id"], **route(ticket, rules)}))


if __name__ == "__main__":
    main(*sys.argv[1:3])
