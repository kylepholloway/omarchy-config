# Herdr desktop: Brands layout and Projects sidebar

Built November 16–17, 2026. Kyle's Herdr desktop app uses a personal layout, **Brands**,
whose sidebar shows **Projects** (Herdr spaces) with company logos, brand colors, and each
project's coding agents as cards. It replaces Herdr's separate Agents panel.

## What you see

- **Logos instead of letter tiles** for Holloway Network, Archway, Rockefeller, Nessi, SoCo,
  Personal and Omarchy. Omarchy is the all-purpose home space (named "Omarchy" on November
  17, 2026; it also matches when Herdr calls it `~`), for system setup and Claude sessions
  that aren't tied to a project. On the Mac the same home-folder space is **Mac**, with the
  Apple logo (`brands/mac.png`, drawn from the `apple.logo` SF Symbol) and its notes in
  `~/Documents/mac-notes.md` (the Home tab's `notes` prop).
  A space matches a brand by its name, else by the folder its first terminal is in
  (`~/Work/<Workstream>/...` or a repo name such as `archway-platform`). Anything unmatched
  keeps Herdr's colored letter tile.
- **Brand colors.** The selected project gets a thin outline and faint tint in its brand
  color; agent cards are outlines in that color, and the focused card is a solid fill with
  dark or white text, whichever reads better.
- **Agent cards** under each project, grouped Needs you / Done / Working / Idle with
  counts, showing the program icon, the agent's name (its tab's name once you rename the
  tab, if it is the tab's only pane; else Claude's own title), time since its status last changed,
  and its status. Click a card to go to that pane; right-click it for that agent's menu
  (rename, split, zoom, close its pane: closing a card never closes the project). The
  project row shows the same counts on the right, then a **+** that starts Claude Code,
  Codex or a terminal as a new tab in that project's folder, and before it a house that
  opens the project's Home tab. Terminals without an agent get cards too, under
  **Terminals**, named after their folder. Right-click the project's name for the
  project's menu. Since November 30, 2026 the sidebar is the only way to tabs: the tab bar
  (`my-tabs`) no longer lists them or has a +, and keeps only Files, Changes and room for
  what comes next.
- **Home tabs**: every project's first tab (`ctrl-1`) is the `Home` mod. It shows the logo,
  name, folder and agent counts; buttons for New Claude Code and Terminal;
  **recent Claude sessions** (AI titles, newest first; click to resume with
  `claude --resume` in the folder it ran in, or to jump to it when it is already open);
  the project's **repos** (branch when not main, changed files, ahead/behind; click for
  lazygit); and **open pull requests** (checks, review state; people's first, bots' last;
  click to open on GitHub). Sessions and repos refresh every 30 seconds, pull requests every
  5 minutes. Claude Code's own `.claude/settings.local.json` and worktrees don't count as
  changes. A mod pane never exits, so the project stays when all its terminals close.
  Close the Home tab to let a project go.
- **Notes** on each Home tab: a markdown box that autosaves to `NOTES.md` in the project
  folder (Omarchy: `~/Documents/omarchy-notes.md`), so Claude sessions there can read it.
  Edits made elsewhere load in when you aren't typing; if both change at once, yours wins
  and it says so.
- **Notifications** (`my-toast`, a clone of Herdr's `toast`, set as the layout's `toast`):
  while Herdr isn't the focused window, an agent's done or needs-you alert also goes to
  Omarchy's notification center. Clicking it runs the alert's action (go to the agent) and
  focuses Herdr. In-app toasts are unchanged.
- **Focused pane outline** uses the theme's purple (`selected`) instead of the bright accent,
  so it follows Omarchy theme changes without shouting. Pane corners follow Omarchy's window
  rounding (Hyprland `decoration:rounding`, 0 today; Omarchy's rounded-corners toggle makes
  it 6): `my-spaces` checks every 20 seconds and rewrites the Brands layout only when it
  changes.
- **Window title** names the active project ("Archway · Herdr") for the window switcher.
- **Top bar** (`my-tabs`, a clone of Herdr's `tabs`): Files, Changes, **Inbox** (what
  waits on you, with its count), **Factory** (the orchestrations, [factory.md](factory.md)) and
  **Skills** ([skills.md](skills.md)). Its tab
  list (brand-tinted tabs, logo on Home) is switched off; the code is kept in `main.js`.

## Files

| Repo path | Live path | How |
|---|---|---|
| `config/herdr-app/mods/my-spaces/` | `~/.config/herdr-app/mods/my-spaces` | copy (see below) |
| `config/herdr-app/mods/Home/` | `~/.config/herdr-app/mods/Home` | copy |
| `config/herdr-app/mods/my-tabs/` | `~/.config/herdr-app/mods/my-tabs` | copy |
| `config/herdr-app/mods/my-toast/` | `~/.config/herdr-app/mods/my-toast` | copy |
| `config/herdr-app/mods/factory/` | `~/.config/herdr-app/mods/factory` | copy |
| `config/herdr-app/layouts/brands.json` | `~/.config/herdr-app/layouts/brands.json` | copy (Herdr rewrites it) |
| (Skillshare-managed) | `~/.config/herdr-app/mods/skillshare` | `skillshare plugin`, see [skills.md](skills.md) |

- `mods/my-spaces/brands.js` is the one place to edit: each brand's name, logo, color,
  matching words and folder. Edits to the live copy apply at once.
- `mods/my-spaces/brands/*.png` are 72px rounded tiles, made with `rsvg-convert` and
  ImageMagick from each repo's own favicon or logo (Nessi's is the "n" cut from its
  wordmark, white on its primary-400 green; Rockefeller's is the public website's favicon;
  Omarchy's is the bold O from its wordmark: the system icon's thin pixel lines broke up at
  sidebar size).
- Herdr writes `gpui-kit.d.ts` and `jsconfig.json` into every mod folder on start; they are
  git-ignored.
- **Both are copies, not symlinks.** Herdr's hot reload does not see edits made through a
  symlinked mod folder (tested November 17, 2026: the change only showed after replacing
  the link), and Herdr rewrites layout files itself (a theme pick, for example), which would
  replace a symlink with a plain file. Symlinked mod files also stop the mod loading: Herdr
  refuses an import whose real path leaves its folder ("module `./brands.js` resolves outside
  the application directory", November 30, 2026). `install.sh` therefore copies everything
  under `config/herdr-app/`, replacing old links but never a real file; on other computers
  use `scripts/herdr-sync.sh pull`. Edit the live files,
  then copy them back:

```sh
~/Work/Personal/omarchy-config/scripts/herdr-sync.sh push
```
- Theme colors come from the Omarchy `50-herdr-desktop` hook (see the README), not from
  these files.

## Restore on a new machine

The same steps on every computer (Omarchy, the MacBook Pro, the home server). On Omarchy,
`install.sh` also places these files.

```sh
git -C ~/Work/Personal/omarchy-config pull
~/Work/Personal/omarchy-config/scripts/herdr-sync.sh pull
herdr-app do layout.switch --name brands
```

`herdr-sync.sh` copies the five mods (`my-spaces`, `Home`, `my-tabs`, `my-toast`,
`factory`), `layouts/brands.json`, `settings.json` and the
shortcuts: `keys.json` on Linux, `keys.mac.json` on macOS (the Mac's `cmd` keys, so
`cmd-c`/`cmd-v` copy and paste); both land as the live `keys.json`. The rest of `~/.config/herdr-app` is shipped by Herdr or belongs to one
computer (`shared.json` and `data/` hold that computer's space ids), so it stays out.
Herdr's `omarchy` theme is generated by Omarchy's `50-herdr-desktop` hook. On the Mac
and the server, `pull` runs `scripts/herdr-theme.py`, which builds the same
`themes/omarchy.json` from a repo theme (`HERDR_THEME`, default `banana-blueberry`), so
`settings.json` is identical everywhere. Keep that default on the theme Omarchy uses.

On macOS the script also syncs the Mac's Herdr terminal (TUI) setup, kept in `mac/` so
`install.sh` never links it onto Omarchy:

| Repo | Live |
| --- | --- |
| `mac/herdr/config.toml` | `~/.config/herdr/config.toml` (the `ctrl+space` prefix, sidebar rows, file viewer and link keys) |
| `mac/bin/herdr-files-here`, `mac/bin/herdr-open-url` | `~/.local/bin/` (called by those keys) |
| `mac/theme/apply.py`, `mac/theme/banana-blueberry.toml` | `~/.config/theme/` (renders the theme into Ghostty, Herdr, Claude Code, delta, the file viewer, Helix and micro) |

`config/herdr/config.toml` is the Omarchy version, which mirrors the old tmux setup. The
file viewer plugin itself installs from GitHub with `herdr plugin install
smarzban/herdr-file-viewer`; its config is written by `apply.py`.

The Home mod's paths work on macOS too (`/Users/<you>` shortens to `~`; the Omarchy
space's notes are `<home>/Documents/omarchy-notes.md`). Project folders differ per
computer, so make the spaces and Home tabs with the commands below, using that
computer's folders. `my-toast`'s desktop notifications use `notify-send` and `hyprctl`,
so they only work on Omarchy; in-app toasts work everywhere.

## Machines

Herdr has no account. Each computer keeps its own list of the machines it reaches over
ssh, and names them itself, so give every machine the same name everywhere:

| Machine | Hostname | Name in Herdr |
|---|---|---|
| This Omarchy desktop | `omarchy` | Omarchy |
| The MacBook Pro | `kyle` | Mac |

On the other computers, add this one with that name (the ssh target must reach it, for
example over NetBird):

```sh
hc machine add kyle@omarchy --name Omarchy
```

The sidebar calls the local computer by its name from `MACHINES` in
`mods/my-spaces/brands.js` (looked up by `hostname -s`), or "This computer" when it isn't
listed. Add the MacBook Pro and the home server there once their hostnames are known.

Spaces and tabs live in herdr-core, not in files. Name each project space explicitly
(`herdr-app do space.rename --id <space id> --name Archway`): an unnamed space is named
after its first terminal's folder and falls back to the folder it was created in once its
terminals close. To give a project its Home tab again (space id from `herdr-app ls`,
folder is the project's; Omarchy's props add `"exact": true` so only sessions started in
`~` itself show, and `"repos": "/home/kyle/Work/Personal"`):

```sh
herdr-app do tab.new '{"space":"<space id>","name":"Home","mod":"Home","props":{"space":"<space id>","folder":"/home/kyle/Work/Archway"},"focus":false}'
herdr-app do tab.move '{"id":"<tab id it printed>","index":0}'
```

Write a new mod's `mod.json` (`{"place": "none"}`) before or with its `main.js` (stage the
folder elsewhere and move it in whole): the first time Herdr sees a mod folder without one,
it docks a copy into the shown layout. A mod pane's header shows the mod's folder name,
which is why the Home mod's folder is called `Home`.

`ctrl-shift-l` cycles back to Herdr's own `main` layout; `ctrl-alt-shift-escape` always
resets to it.

## Checkpoint

Git tag `herdr-very-pleased` (November 17, 2026) marks the look Kyle approved before the
second wave (session resume, repos and pull requests on Home, branded tab bar).

## After Herdr updates

`my-spaces` is a clone of Herdr's shipped `spaces` mod (version 0.1.16), `my-tabs` of its
`tabs` mod, `my-toast` of its `toast` mod, and `brands.json` of its `main` layout. Herdr never updates clones, so they miss later fixes to the
originals. If the sidebar misbehaves after an update, clone the new `spaces` mod and
re-apply the changes (logos, cards, segments, counts, colors, the
"Projects" header) from this folder's `main.js`.
