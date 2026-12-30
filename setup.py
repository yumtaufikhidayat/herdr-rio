#!/usr/bin/env python3
"""Install herdr-rio into ~/.config/herdr-app and ~/rio. Anything it would overwrite is backed up first."""
import json, pathlib, re, shutil, sys, time

REPO = pathlib.Path(__file__).resolve().parent
HOME = pathlib.Path.home()
APP, RIO = HOME / ".config/herdr-app", HOME / "rio"
BACKUP = RIO / "backup" / time.strftime("%Y%m%d-%H%M%S")


def write(target, content):
    if target.exists():
        if target.read_text() == content:
            return
        kept = BACKUP / target.relative_to(HOME)
        kept.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(target, kept)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content)
    print("  wrote", target)


def ask_config():
    name = input("Your name (for the greeting): ").strip()
    projects = {}
    print("Add your project folders (git repos with a GitHub remote). Empty line to finish.")
    while True:
        line = input("  folder: ").strip()
        if not line:
            break
        path = pathlib.Path(line).expanduser().resolve()
        if not path.is_dir():
            print("  not a folder, try again")
            continue
        projects[path.name] = str(path)
    return {"name": name, "max_workers": 5, "projects": projects}


def git_panel(name, path):
    slug = "git-" + re.sub(r"[^a-z0-9]+", "-", name.lower())
    return {"id": slug, "type": "column", "children": [
        {"id": slug + "-pick", "type": "block", "size": {"px": 40}, "content": {"mod": "rio", "props": {"view": "gitpick", "on": slug}}},
        {"id": slug + "-panel", "type": "block", "content": {"mod": "git-panel", "props": {"root": str(pathlib.Path(path).expanduser())}}}]}


def side_stack(node):
    if node.get("id") == "side":
        return node
    return next((found for child in node.get("children", []) if (found := side_stack(child))), None)


def main():
    if not APP.is_dir():
        sys.exit("~/.config/herdr-app not found. Install the Herdr desktop app and open it once first.")
    existing = RIO / "config.json"
    config = json.loads(existing.read_text()) if existing.exists() else ask_config()
    if not config["projects"]:
        sys.exit("No projects given, nothing installed.")
    write(existing, json.dumps(config, indent=2) + "\n")

    for folder, target in (("mod/rio", APP / "mods/rio"), ("rio/scripts", RIO / "scripts"), ("themes", APP / "themes")):
        for source in sorted((REPO / folder).iterdir()):
            if source.is_file():
                write(target / source.name, source.read_text())

    layout = json.loads((REPO / "layouts/rio.json").read_text())
    side_stack(layout)["children"] += [git_panel(n, p) for n, p in config["projects"].items()]
    write(APP / "layouts/rio.json", json.dumps(layout, indent=2) + "\n")
    write(APP / "layouts/terminal-rio.json", (REPO / "layouts/terminal-rio.json").read_text())

    projects = "\n".join(f"- {n}: {pathlib.Path(p).expanduser()}" for n, p in config["projects"].items())
    template = (REPO / "rio/CLAUDE.md.template").read_text()
    write(RIO / "CLAUDE.md", template.replace("{{PROJECTS}}", projects).replace("{{MAX}}", str(config.get("max_workers", 5))))

    keys = APP / "keys.json"
    wanted = {"cmd-shift-i": "mod.open:rio", "cmd-shift-r": "layout.switch:rio"}
    if keys.exists():
        data = json.loads(keys.read_text())
        added = {k: v for k, v in wanted.items() if k not in data.setdefault("global", {})}
        if added:
            data["global"].update(added)
            write(keys, json.dumps(data, indent=2) + "\n")
    else:
        print("  no keys.json yet; add these shortcuts yourself if you want them:", wanted)

    if BACKUP.exists():
        print("\nPrevious versions are in", BACKUP)
    print("""
Next:
  1. In the Herdr app, create a space named "rio" with the folder ~/rio, and run `claude` in it.
  2. Switch to the Rio layout (Cmd+Shift+R, or the layout picker).
  3. Make sure `gh auth status` works so the PR and Issue tabs can load.""")


if __name__ == "__main__":
    main()
