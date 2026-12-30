#!/usr/bin/env python3
"""7-day activity stats (WakaTime-like) from local Claude Code transcripts. Nothing leaves the machine."""
import datetime as dt, json, time
import rio

GAP = 15 * 60  # longer silences than this are not counted as active time (WakaTime's default)
# USD per million tokens: input, 5m cache write, 1h cache write, cache read, output.
# platform.claude.com/docs/en/about-claude/pricing
PRICE = {"claude-sonnet-5-6": (2, 2.5, 4, .1, 10), "claude-sonnet-5-5": (2, 2.5, 4, .1, 10),
         "claude-opus-5-6": (4, 5, 8, .2, 20), "claude-opus-5-5": (4, 5, 8, .2, 20),
         "claude-fable-5-2": (8, 10, 16, .2, 40), "claude-haiku-4-5": (1, 1.25, 2, .1, 5)}

def typed(r):
    """A message the user typed (not a tool result, system note, or worker report)."""
    if r.get("type") != "user" or r.get("isMeta") or r.get("isSidechain") or r.get("isCompactSummary"): return False
    c = (r.get("message") or {}).get("content")
    if isinstance(c, list):
        if any(b.get("type") == "tool_result" for b in c): return False
        c = " ".join(b.get("text", "") for b in c)
    return bool(c) and not c.lstrip().startswith(("<", "[rio-worker", "[Request interrupted", "Caveat:", "This session is being continued"))

def collect():
    today = dt.date.today()
    days = [(today - dt.timedelta(6 - i)).isoformat() for i in range(7)]
    events, edits, failed, seen = [], {}, set(), set()
    day = {d: {"seconds": 0, "projects": {}} for d in days}
    total = {"lines": 0, "in": 0, "out": 0, "cost": 0.0, "prompts": 0, "unpriced": 0}
    kinds, sessions = {"Writing code": 0, "Reading": 0, "Commands": 0, "Other": 0}, set()
    since = time.time() - 8 * 86400
    for project, folder in {"rio": rio.RIO, **rio.PROJECTS}.items():
        for f in rio.transcripts(folder):
            if f.stat().st_mtime < since: continue
            for r in rio.rows(f):
                if not r.get("timestamp"): continue
                stamp = dt.datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).astimezone()
                if stamp.date().isoformat() not in day: continue
                events.append((stamp.timestamp(), stamp.date().isoformat(), project))
                sessions.add(f.stem)
                m = r.get("message") or {}
                blocks = m.get("content") if isinstance(m.get("content"), list) else []
                if typed(r): total["prompts"] += 1
                for b in blocks:
                    if not isinstance(b, dict): continue
                    if b.get("type") == "tool_result" and b.get("is_error"): failed.add(b.get("tool_use_id"))
                    if b.get("type") != "tool_use" or b.get("id") in seen: continue
                    seen.add(b.get("id"))
                    name, i = b.get("name"), b.get("input") or {}
                    kinds["Writing code" if name in ("Edit", "Write", "NotebookEdit") else "Commands" if name == "Bash"
                          else "Reading" if name in ("Read", "Grep", "Glob", "WebSearch", "WebFetch") else "Other"] += 1
                    if name in ("Edit", "Write"):
                        edits[b["id"]] = len(str(i.get("new_string") or i.get("content") or "").splitlines())
                u, key = m.get("usage"), (m.get("id"), r.get("requestId"))
                if not u or key in seen: continue
                seen.add(key)
                split = u.get("cache_creation") or {}
                hour = split.get("ephemeral_1h_input_tokens", 0)
                write = u.get("cache_creation_input_tokens", 0) or 0
                n = (u.get("input_tokens", 0) or 0, write - hour, hour, u.get("cache_read_input_tokens", 0) or 0, u.get("output_tokens", 0) or 0)
                total["in"] += sum(n[:4]); total["out"] += n[4]
                price = PRICE.get(m.get("model"))
                if price: total["cost"] += sum(a * b for a, b in zip(n, price)) / 1e6
                else: total["unpriced"] += sum(n)
    total["lines"] = sum(n for k, n in edits.items() if k not in failed)
    # All sessions share one timeline, so parallel workers are not counted twice.
    events.sort()
    for (a, _, _), (b, d, project) in zip(events, events[1:]):
        if b - a <= GAP:
            day[d]["seconds"] += b - a
            day[d]["projects"][project] = day[d]["projects"].get(project, 0) + b - a
    return {**total, "at": time.time(), "sessions": len(sessions), "kinds": kinds,
            "days": [{"day": d, **day[d]} for d in days], "projects": ["rio", *rio.PROJECTS]}

if __name__ == "__main__":
    print(json.dumps(collect()))
