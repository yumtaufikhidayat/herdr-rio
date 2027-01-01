<img src="docs/icons/rio-icon.svg" alt="Rio icon" width="96">

# rio

[![CI](https://github.com/yumtaufikhidayat/rio/actions/workflows/ci.yml/badge.svg)](https://github.com/yumtaufikhidayat/rio/actions/workflows/ci.yml)

**Rio**, a coordinator harness for the [Herdr](https://herdr.dev) desktop app: you talk to one Claude Code agent (Rio), and Rio runs a worker agent in each of your projects.

The UI is inspired by [a video by Eko Kurniawan Khannedy (PZN)](https://youtu.be/4SwP4-2CL54). This is a personal project, not affiliated with Herdr or PZN.

![The Rio layout in Herdr: worker list, usage limits and hardware monitor on the left, the chat with Rio in the middle, and the board with greeting, counters and 7-day summary on the right](docs/overview.png)

*The main layout. All screenshots use demo data. The chat (shown with the optional [chat bubbles](#chat-bubbles-optional) mod), the worker list and the Plan button with its badge are redrawn mock-ups.*

## Features
- **Explorer**: worker list, remaining Claude usage limits (and Antigravity, if installed), hardware monitor.
- **Board, Inbox, Kanban**: ideas, decisions and worker status per project.
- **Plan**: your own board, apart from the Inbox, with Plan, In Progress and Done columns. Add, edit, move or delete cards, filter them by project, and send one to Rio to talk it over. The toolbar badge counts the unfinished ones.
- **PR and Issue** windows fed by GitHub, including PR history.
- **Git** panel per project (a project's tab shows up while its worker is running).
- **Summary**: tokens and coding activity over the last 7 days.
- **Pomodoro**, Indonesian prayer times with Hijri calendar and public holidays, and a joke that changes with the time of day.

## Screens
**Plan**: your own board with Plan, In Progress and Done columns, filtered by project.

![Plan window: a new-plan field and project filter chips above three columns of cards, Plan, In Progress and Done](docs/plan.png)

**Inbox**: every idea and decision, with buttons that answer Rio for you.

![Inbox window: a list of three open items on the left, and the selected item's source, context, answer buttons and history on the right](docs/inbox.png)

**Summary, activity**: active time per project and what the agents spent it on.

![Activity tab: total active time, daily figures, a stacked bar chart per project and action categories](docs/activity.png)

**Summary, tokens**: Claude Code tokens per day and per project.

![Tokens tab: a bar chart of tokens for the last seven days and the total per project](docs/tokens.png)

**Prayer times and calendar**: a month view with Hijri dates, Indonesian public holidays and a city picker.

![Prayer Times window: a December 2026 calendar with Hijri dates and holidays on the left, the day's prayer schedule on the right, and a city search with city buttons below](docs/prayer.png)

## Requirements
- macOS
- The Herdr desktop app, opened at least once
- [Claude Code](https://claude.com/claude-code), `python3`, `git`, and `gh` (signed in with `gh auth login`)

## Install
Or let Claude Code do it for you. Paste this into a session:
```
Clone https://github.com/yumtaufikhidayat/rio into a folder named rio-setup, read through it first, then install it.
```

By hand:
```sh
git clone https://github.com/yumtaufikhidayat/rio.git rio-setup
cd rio-setup
python3 setup.py
```
The clone is named `rio-setup` because `~/rio` is the folder Rio works in.

`setup.py` asks for your name and your project folders. Files it would overwrite are backed up to `~/rio/backup/` first.

Then, in Herdr: create a space named `rio` with the folder `~/rio`, run `claude` in it, and switch to the Rio layout (`Cmd+Shift+R`).

To change your projects later, edit `~/rio/config.json` and run `python3 setup.py` again.

## Chat bubbles (optional)
A Claude Code mod that shows your messages in bubbles on the right and Rio's replies on the left, each with its time. `setup.py` does not install it.

![Chat bubbles: your messages on the right and Rio's replies on the left, each with its time](docs/chat-bubbles.png)

*A redrawn mock-up with demo data.*

From the clone:
```sh
mkdir -p ~/rio/plugins && cp -R plugins/. ~/rio/plugins/
cd ~/rio
claude plugin marketplace add ~/rio/plugins
claude plugin install chat-bubbles@rio-local --scope local
```
Then run `/reload-plugins` in Rio's session. The mod is enabled for `~/rio` only. To turn it off, run `claude plugin disable chat-bubbles@rio-local` there.

## Language
The app UI is in English. Rio's rules (`~/rio/CLAUDE.md`), the messages the buttons send to Rio, and the code comments are in Indonesian. Edit `CLAUDE.md` if you want Rio to work in another language.

## Network access
| Destination | Used for |
|---|---|
| GitHub (through `gh` and `git fetch`) | pull requests, issues, branches |
| api.myquran.com, open-meteo.com | prayer times and city search (sends place name and date) |
| Google's Indonesian holiday calendar | holidays and Hijri dates |
| v2.jokeapi.dev | jokes |

Activity statistics are computed from the Claude Code logs on your machine. The usage panel runs the `claude` CLI (and `agy`, if installed) to read your remaining limits.

## Development
`python3 tests/check.py` checks syntax and JSON, then installs into a temporary home folder and runs the scripts there. CI runs the same command on macOS. It needs `node`, and it does not start the Herdr app, so check UI changes there yourself.

## Credits
- Jokes come from [JokeAPI](https://v2.jokeapi.dev) by [Sv443](https://github.com/Sv443-Network/JokeAPI), in safe mode.
- UI inspiration: [Eko Kurniawan Khannedy (PZN)](https://youtu.be/4SwP4-2CL54).

## Before you use it
- Rio starts workers that can write code in your projects. Read `~/rio/CLAUDE.md` for the rules they follow, including asking before any push, merge or delete.
- Built-in public holidays cover 2026 and 2027. Prayer times and the calendar are made for Indonesia.
- Provided as is, without warranty. See [LICENSE](LICENSE).
