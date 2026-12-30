#!/usr/bin/env python3
"""Sisa limit Claude dan Antigravity lewat CLI resminya (tanpa pesan ke model, tanpa membaca token login)."""
import json, os, shutil, subprocess, tempfile
from datetime import datetime


def cli(name):
    return shutil.which(name) or os.path.expanduser(f"~/.local/bin/{name}")


def run(args, stdin=""):
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    env["PATH"] = env.get("PATH", "") + os.pathsep + os.path.expanduser("~/.local/bin") + os.pathsep + "/opt/homebrew/bin"
    return subprocess.run(args, input=stdin, capture_output=True, text=True, timeout=30, env=env, cwd=tempfile.gettempdir()).stdout


def stamp(iso):
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000) if iso else None


def claude():
    ask = {"type": "control_request", "request_id": "usage", "request": {"subtype": "get_usage", "skip_behaviors": True}}
    out = run([cli("claude"), "-p", "--safe-mode", "--no-session-persistence", "--input-format", "stream-json",
               "--output-format", "stream-json", "--verbose"], json.dumps(ask) + "\n")
    for line in out.splitlines():
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if msg.get("type") == "control_response":
            limits = msg["response"]["response"]["rate_limits"]
            read = lambda w: w and {"pct": w["utilization"], "resets": stamp(w.get("resets_at"))}
            return [{"name": "Claude", "h5": read(limits.get("five_hour")), "week": read(limits.get("seven_day"))}]
    raise RuntimeError("claude did not respond")


def agy():
    groups = json.loads(run([cli("agy"), "usage", "--json"]))["command"]["data"]["groups"]
    rows = []
    for g in groups:
        windows = {b["window"]: {"pct": (1 - b["remaining_fraction"]) * 100, "resets": stamp(b.get("reset_time"))} for b in g["buckets"]}
        rows.append({"name": "Agy Gemini" if "Gemini" in g["name"] else "Agy Claude/GPT", "h5": windows.get("5h"), "week": windows.get("weekly")})
    return rows


result = {"rows": [], "errors": []}
for source in (claude, agy):
    if not os.path.exists(cli(source.__name__)):
        continue  # tool not installed
    try:
        result["rows"] += source()
    except Exception as e:
        result["errors"].append(f"{source.__name__}: {e}"[:150])
print(json.dumps(result))
