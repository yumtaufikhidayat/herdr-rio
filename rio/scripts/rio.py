#!/usr/bin/env python3
"""Data Rio: inbox, tracker worker, GitHub, statistik. `rio.py <perintah> -h`."""
import argparse, datetime as dt, fcntl, json, os, pathlib, re, shutil, subprocess, sys, time

HOME = pathlib.Path.home()
RIO = HOME / "rio"
DATA = RIO / "data"
STATE, GH = DATA / "state.json", DATA / "github.json"
try:
    CONFIG = json.loads((RIO / "config.json").read_text())
except OSError:
    sys.exit("~/rio/config.json is missing; run setup.py from the rio repo")
PROJECTS = {name: pathlib.Path(path).expanduser() for name, path in CONFIG["projects"].items()}
MAX_WORKERS = CONFIG.get("max_workers", 5)

def now(): return dt.datetime.now().isoformat(timespec="minutes")

def sh(*cmd, cwd=None):
    env = {**os.environ, "PATH": os.environ.get("PATH", "") + f":/opt/homebrew/bin:{HOME}/.local/bin"}
    exe = shutil.which(cmd[0], path=env["PATH"]) or cmd[0]
    r = subprocess.run([exe, *cmd[1:]], cwd=cwd, env=env, capture_output=True, text=True, timeout=60)
    if r.returncode: raise RuntimeError(r.stderr.strip() or r.stdout.strip())
    return r.stdout

def load(path, default):
    try: return json.loads(path.read_text())
    except (OSError, ValueError): return default

def save(path, value):
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(value, indent=1, ensure_ascii=False))
    tmp.replace(path)

class edit:
    """Kunci + baca + tulis state, aman dipakai Rio dan worker barengan."""
    def __enter__(self):
        DATA.mkdir(parents=True, exist_ok=True)
        self.lock = open(DATA / ".lock", "w"); fcntl.flock(self.lock, fcntl.LOCK_EX)
        self.s = load(STATE, {"inbox": [], "workers": []})
        return self.s
    def __exit__(self, exc, *_):
        if exc is None: save(STATE, self.s)
        self.lock.close()

def find(items, key, value):
    for x in items:
        if x[key] == value: return x
    sys.exit(f"tidak ada: {value}")

def log(item, kind, text):
    item["updated"] = now()
    item.setdefault("history", []).append({"at": now(), "kind": kind, "text": text})

# ---------- inbox ----------
def inbox_add(a):
    with edit() as s:
        item = {"id": f"i{len(s['inbox']) + 1}", "type": a.type, "project": a.project, "title": a.title,
                "stage": a.stage, "ask": a.ask or "", "context": a.context or "", "choices": a.choice or [],
                "links": a.link or [], "from": a.source, "created": now()}
        log(item, "added", a.title); s["inbox"].append(item)
    print(item["id"])

def inbox_set(a):
    with edit() as s:
        item = find(s["inbox"], "id", a.id)
        for k in ("type", "project", "title", "stage", "ask", "context"):
            if getattr(a, k) is not None: item[k] = getattr(a, k)
        if a.choice is not None: item["choices"] = a.choice
        if a.link is not None: item["links"] = a.link
        log(item, "set", a.note or f"stage={item['stage']}")

# ---------- worker ----------
def rio_space():
    for sp in json.loads(sh("herdr-app", "ls"))["spaces"]:
        if sp["name"] == "rio": return sp["id"]
    sys.exit("space 'rio' tidak ada di app Herdr")

def terminals():
    try: return json.loads(sh("hc", "ls"))["terminals"]
    except Exception: return []

def rio_terminal(terms):
    return next((t["address"] for t in terms if t.get("agent") == "claude-code" and t.get("cwd") == str(RIO)), None)

def worker_start(a):
    folder = PROJECTS[a.project]
    name = "w-" + re.sub(r"[^a-z0-9-]+", "-", a.name.lower()).strip("-")
    terms = terminals(); live = {t["address"] for t in terms}
    with edit() as s:
        active = [w for w in s["workers"] if w.get("terminal") in live and w["status"] != "dropped"]
        if any(w["name"] == name for w in active): sys.exit(f"{name} sudah jalan; kirim tugas lewat hc send")
        if len(active) >= MAX_WORKERS: sys.exit(f"sudah {MAX_WORKERS} worker aktif")
        marker = f"rio-worker:{name}:{int(time.time())}"
        brief = f"""[{marker}] Kamu worker Rio untuk project {a.project} ({folder}). Kamu BUKAN Rio.
Tugas: {a.task}
Batasan: tanya user dulu sebelum push, merge, atau menghapus apa pun. Sumber hanya GitHub (gh); jangan akses Teams, Slack, atau Jira.
Catat status setiap ganti langkah:
  python3 {__file__} worker progress {name} "<yang baru terjadi>" --phase build|ship --next "<berikutnya>"
Butuh keputusan user: tambahkan --decision "<pertanyaan>" (opsi: --choice "a: ..." --choice "b: ...").
Selesai: tambahkan --status done --report "<2-3 baris: branch, file berubah, hasil test>".
Setelah selesai atau mentok, kabari Rio: hc send {rio_terminal(terms) or '<terminal Rio>'} "[{name}] <ringkasan>"."""
        out = json.loads(sh("herdr-app", "do", "tab.new", json.dumps({
            "space": rio_space(), "name": name, "folder": str(folder), "argv": ["claude"], "task": brief, "focus": False})))
        w = {"name": name, "project": a.project, "title": a.task, "status": "working", "phase": "build", "next": "membaca repo",
             "decision": "", "choices": [], "report": "", "terminal": out.get("terminal"), "item": a.item, "marker": marker,
             "brief": brief, "created": now()}
        log(w, "added", a.task)
        s["workers"] = [x for x in s["workers"] if x["name"] != name] + [w]
        if a.item:
            item = find(s["inbox"], "id", a.item); item["stage"] = "dikerjakan"; log(item, "set", f"dikerjakan {name}")
    print(f"{name} jalan di terminal {w['terminal']}")

def worker_progress(a):
    with edit() as s:
        w = find(s["workers"], "name", a.name)
        w["status"] = a.status or ("needs_decision" if a.decision else "working")
        w["decision"], w["choices"] = a.decision or "", a.choice or []
        for k in ("phase", "next", "report"):
            if getattr(a, k): w[k] = getattr(a, k)
        log(w, "progress", a.text)
        if w.get("item"):
            item = find(s["inbox"], "id", w["item"])
            item["stage"] = {"needs_decision": "perlu dijawab", "done": "selesai"}.get(w["status"], "dikerjakan")
            item["ask"], item["choices"] = w["decision"], w["choices"]

# ---------- plan (daftar rencana milik user) ----------
def plan_status(p):
    # Plan lama cuma punya "done"; kolom papannya diturunkan dari situ.
    return p.get("status") or ("done" if p.get("done") else "todo")

def plan_add(a):
    title = a.title.strip()
    if not title: sys.exit("judul plan kosong")
    with edit() as s:
        plans = s.setdefault("plans", [])
        n = 1 + max((int(p["id"][1:]) for p in plans), default=0)
        plans.append({"id": f"p{n}", "title": title, "project": a.project or "", "status": "todo", "done": False, "created": now(), "updated": now()})
    print(f"p{n}")

def plan_set(a):
    with edit() as s:
        p = find(s.get("plans", []), "id", a.id)
        if a.title is not None and a.title.strip(): p["title"] = a.title.strip()
        if a.project is not None: p["project"] = a.project
        status = a.status or {"yes": "done", "no": "todo"}.get(a.done)
        if status: p["status"], p["done"] = status, status == "done"
        p["updated"] = now()

def plan_rm(a):
    with edit() as s:
        s["plans"].remove(find(s.get("plans", []), "id", a.id))

def plan_list(a):
    for p in load(STATE, {}).get("plans", []):
        print(f"{p['id']} [{ {'todo': ' ', 'doing': '~', 'done': 'x'}[plan_status(p)]}] {p['title']}" + (f"  ({p['project']})" if p["project"] else ""))

# ---------- github / statistik ----------
FIELDS = "number,title,url,author,createdAt,updatedAt,labels,assignees,body,comments"

def sync(force=False):
    old = load(GH, {})
    if not force and time.time() - old.get("at", 0) < 300: return old
    DATA.mkdir(parents=True, exist_ok=True)
    out = {"at": time.time(), "pr": [], "issue": [], "history": [], "errors": []}
    try: me = sh("gh", "api", "user", "-q", ".login").strip()
    except Exception as e: me = ""; out["errors"].append(str(e))
    for project, folder in PROJECTS.items():
        for kind in ("pr", "issue"):
            try:
                extra = ",reviewRequests" if kind == "pr" else ""
                for x in json.loads(sh("gh", kind, "list", "--state", "open", "-L", "100", "--json", FIELDS + extra, cwd=folder)):
                    mine = x["author"]["login"] == me
                    age = (time.time() - dt.datetime.fromisoformat(x["updatedAt"].replace("Z", "+00:00")).timestamp()) / 86400
                    out[kind].append({"project": project, "number": x["number"], "title": x["title"], "url": x["url"],
                        "author": x["author"]["login"], "created": x["createdAt"][:10], "updated": x["updatedAt"][:10],
                        "labels": [l["name"] for l in x["labels"]], "body": (x["body"] or "")[:3000],
                        "comments": len(x["comments"]), "mine": mine, "stale": age > 30,
                        "assigned": any(p["login"] == me for p in x["assignees"]),
                        "review": any(p.get("login") == me for p in x.get("reviewRequests", []))})
            except Exception as e: out["errors"].append(f"{project} {kind}: {e}")
        # Semua PR yang pernah ada (open, merged, closed), tanpa komentar supaya tetap ringan.
        try:
            for x in json.loads(sh("gh", "pr", "list", "--state", "all", "-L", "500", "--json", "number,title,url,author,createdAt,updatedAt,state,body", cwd=folder)):
                out["history"].append({"project": project, "number": x["number"], "title": x["title"], "url": x["url"],
                    "author": x["author"]["login"], "created": x["createdAt"][:10], "updated": x["updatedAt"][:10],
                    "state": x["state"].lower(), "body": (x["body"] or "")[:600]})
        except Exception as e:
            out["errors"].append(f"{project} history: {e}")
            out["history"] += [h for h in old.get("history", []) if h["project"] == project]
    out["history"].sort(key=lambda h: h["created"], reverse=True)
    save(GH, out)
    return out

def transcripts(folder):
    d = HOME / ".claude/projects"
    prefix = re.sub(r"[^A-Za-z0-9]", "-", str(folder))
    return [f for p in d.glob(prefix + "*") for f in p.glob("*.jsonl")]

def rows(path):
    with open(path, errors="replace") as fh:
        for line in fh:
            try: yield json.loads(line)
            except ValueError: pass

def usage():
    cache = DATA / "usage.json"
    old = load(cache, {})
    if time.time() - old.get("at", 0) < 60: return old
    seen, days, projects = set(), {}, {}
    since = time.time() - 7 * 86400
    for project, folder in {"rio": RIO, **PROJECTS}.items():
        for f in transcripts(folder):
            if f.stat().st_mtime < since: continue
            for r in rows(f):
                m = r.get("message") or {}; u = m.get("usage")
                if not u or (m.get("id"), r.get("requestId")) in seen: continue
                seen.add((m.get("id"), r.get("requestId")))
                stamp = dt.datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).astimezone()
                if stamp.timestamp() < since: continue
                day = stamp.date().isoformat()
                n = sum(u.get(k, 0) or 0 for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens"))
                days[day] = days.get(day, 0) + n
                projects.setdefault(project, {}); projects[project][day] = projects[project].get(day, 0) + n
    out = {"at": time.time(), "days": days, "projects": projects}
    DATA.mkdir(parents=True, exist_ok=True); save(cache, out)
    return out

def conversation(w):
    for f in sorted(transcripts(PROJECTS[w["project"]]), key=lambda f: -f.stat().st_mtime)[:8]:
        try:
            if w["marker"] not in f.read_text(errors="replace"): continue
        except OSError: continue
        out = []
        for r in rows(f):
            c = (r.get("message") or {}).get("content")
            if r.get("type") == "assistant" and isinstance(c, list):
                text = " ".join(b.get("text", "") for b in c if b.get("type") == "text").strip()
                if text: out.append({"at": r.get("timestamp", "")[11:16], "text": text[:700]})
        return {"session": f.stem, "messages": out[-4:]}
    return {"session": "", "messages": []}

def snapshot(a):
    s = load(STATE, {"inbox": [], "workers": []})
    terms = terminals(); by = {t["address"]: t for t in terms}
    for w in s["workers"]:
        t = by.get(w.get("terminal"))
        w["live"], w["agent"] = bool(t), (t or {}).get("status", "mati")
        w["conversation"] = conversation(w) if w["live"] else {"session": "", "messages": []}
        w["folder"] = str(PROJECTS[w["project"]])
    print(json.dumps({**s, "rio": rio_terminal(terms), "rioStatus": by.get(rio_terminal(terms), {}).get("status", "mati"),
                      "max": MAX_WORKERS, "github": sync(), "usage": usage(), "projects": list(PROJECTS),
                      "folders": {k: str(v) for k, v in PROJECTS.items()}, "name": CONFIG.get("name", "")}, ensure_ascii=False))

def main():
    ap = argparse.ArgumentParser(); top = ap.add_subparsers(dest="cmd", required=True)
    top.add_parser("snapshot").set_defaults(run=snapshot)
    top.add_parser("sync", help="ambil ulang PR dan issue").set_defaults(run=lambda a: print(json.dumps({k: len(v) for k, v in sync(True).items() if k != "at"})))
    top.add_parser("show").set_defaults(run=lambda a: print(STATE.read_text() if STATE.exists() else "{}"))
    ib = top.add_parser("inbox").add_subparsers(dest="sub", required=True)
    stages = ["ide", "siap", "dikerjakan", "perlu dijawab", "selesai"]
    for name, fn in (("add", inbox_add), ("set", inbox_set)):
        p = ib.add_parser(name); p.set_defaults(run=fn); add = name == "add"
        if not add: p.add_argument("id"); p.add_argument("--note")
        p.add_argument("--type", default="ide" if add else None, help="ide|putusan|pr|issue|review|task")
        p.add_argument("--project", choices=list(PROJECTS), required=add)
        p.add_argument("--title", required=add)
        p.add_argument("--stage", choices=stages, default="ide" if add else None)
        p.add_argument("--ask"); p.add_argument("--context")
        p.add_argument("--choice", action="append"); p.add_argument("--link", action="append")
        if add: p.add_argument("--source", default="user")
    pl = top.add_parser("plan").add_subparsers(dest="sub", required=True)
    p = pl.add_parser("add"); p.set_defaults(run=plan_add); p.add_argument("--title", required=True); p.add_argument("--project", choices=["", *PROJECTS])
    p = pl.add_parser("set"); p.set_defaults(run=plan_set); p.add_argument("id"); p.add_argument("--title")
    p.add_argument("--project", choices=["", *PROJECTS]); p.add_argument("--done", choices=["yes", "no"]); p.add_argument("--status", choices=["todo", "doing", "done"])
    p = pl.add_parser("rm"); p.set_defaults(run=plan_rm); p.add_argument("id")
    pl.add_parser("list").set_defaults(run=plan_list)
    wk = top.add_parser("worker").add_subparsers(dest="sub", required=True)
    p = wk.add_parser("start"); p.set_defaults(run=worker_start)
    p.add_argument("name"); p.add_argument("--project", choices=list(PROJECTS), required=True)
    p.add_argument("--task", required=True); p.add_argument("--item")
    p = wk.add_parser("progress"); p.set_defaults(run=worker_progress)
    p.add_argument("name"); p.add_argument("text"); p.add_argument("--phase", choices=["build", "ship"])
    p.add_argument("--next"); p.add_argument("--decision"); p.add_argument("--choice", action="append")
    p.add_argument("--report"); p.add_argument("--status", choices=["working", "needs_decision", "done", "dropped"])
    a = ap.parse_args(); a.run(a)

if __name__ == "__main__":
    main()
