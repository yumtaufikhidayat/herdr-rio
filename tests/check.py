#!/usr/bin/env python3
"""Checks that run without the Herdr app: syntax, JSON, and a setup.py install into a throwaway HOME."""
import json, os, pathlib, subprocess, sys, tempfile

REPO = pathlib.Path(__file__).resolve().parent.parent


def run(*cmd, **kwargs):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120, **kwargs)
    if r.returncode:
        sys.exit(f"FAILED: {' '.join(map(str, cmd))}\n{r.stdout}{r.stderr}")
    return r.stdout


for path in REPO.rglob("*.py"):
    compile(path.read_text(), str(path), "exec")
print("ok  python syntax")

for path in REPO.rglob("*.json"):
    json.loads(path.read_text())
print("ok  json")

for path in sorted((REPO / "mod").rglob("*.js")):
    run("node", "--input-type=module", "--check", input=path.read_text())
print("ok  javascript syntax")

with tempfile.TemporaryDirectory() as tmp:
    home = pathlib.Path(tmp)
    app, rio, project = home / ".config/herdr-app", home / "rio", home / "code/demo-app"
    for folder in (app, rio, project):
        folder.mkdir(parents=True)
    (app / "keys.json").write_text(json.dumps({"global": {"cmd-shift-i": "keep-mine"}}))
    (rio / "config.json").write_text(json.dumps({"name": "CI", "max_workers": 2, "projects": {"demo-app": str(project)}}))
    env = {**os.environ, "HOME": str(home)}

    run(sys.executable, str(REPO / "setup.py"), env=env)
    layout = (app / "layouts/rio.json").read_text()
    assert "git-demo-app" in layout, "git panel missing from the layout"
    claude = (rio / "CLAUDE.md").read_text()
    assert str(project) in claude and "{{" not in claude, "CLAUDE.md template not filled in"
    keys = json.loads((app / "keys.json").read_text())["global"]
    assert keys["cmd-shift-i"] == "keep-mine" and "cmd-shift-r" in keys, "keys.json merge is wrong"
    assert (app / "mods/rio/main.js").is_file(), "mod not installed"
    print("ok  setup.py install")

    assert "wrote" not in run(sys.executable, str(REPO / "setup.py"), env=env), "second run changed files"
    print("ok  setup.py is idempotent")

    snapshot = json.loads(run(sys.executable, str(rio / "scripts/rio.py"), "snapshot", env=env))
    assert snapshot["name"] == "CI" and "demo-app" in snapshot["folders"], "snapshot ignores config.json"
    json.loads(run(sys.executable, str(rio / "scripts/activity.py"), env=env))
    print("ok  scripts run")
    plan = (sys.executable, str(rio / "scripts/rio.py"), "plan")
    run(*plan, "add", "--title=-first plan", env=env)
    run(*plan, "set", "p1", "--status", "doing", env=env)
    assert "p1 [~] -first plan" in run(*plan, "list", env=env), "plan status"
    run(*plan, "set", "p1", "--done", "yes", env=env)
    assert "p1 [x] -first plan" in run(*plan, "list", env=env), "plan add/set/list"
    run(*plan, "rm", "p1", env=env)
    assert not run(*plan, "list", env=env).strip(), "plan rm"
    print("ok  plan commands")
