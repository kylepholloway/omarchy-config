# Fleet

Every live agent in the project as cards, for watching a multi-agent fleet without hunting
through tabs. Built November 30, 2026, as a Herdr Desktop mod. It replaces the old herdr
terminal plugin `archway.fleet` (`~/.archway-fleet/herdr-fleet`).

## Open and close

- **Mac:** `cmd-shift-a`. **Omarchy:** `ctrl-shift-a`. Or click **Fleet** in the tab bar,
  next to Files and Changes.
- It opens in the side panel beside the current pane, and the same key or button closes
  it. There is only ever one, and like Files and Changes it is remembered per project.
- For a full-width grid, open it as a tab:

```sh
herdr-app do tab.new '{"name":"Fleet","mod":"fleet"}'
```

## Cards

- One card per agent in the shown project, "needs you" first, then working, done and idle,
  newest change first. **All projects** groups every project's agents under its logo;
  **Hide done** drops done and idle agents.
- Each card shows the agent's name (the same one the sidebar shows: pane name, renamed tab,
  else Claude's title), how long it has been in its current state, and its status.
- The second line is what it is doing now, read from the bottom of its screen every 4
  seconds while Fleet is on screen: a held command or warning, else its latest message,
  else its latest tool line. A dot before it means its spinner is showing (working now).
- The third line (wider cards) has its role, its tab and its folder and branch.
- **Needs you** is a red card with a solid "NEEDS YOU" label, and a red bar across the top
  of Fleet names who needs you; click the bar to go there.
- The grid fits the width: a narrow side panel shows one column of compact cards, a wide
  tab shows as many 280px-or-wider columns as fit. Text truncates rather than wrapping.

## Actions

- Click a card to go to that agent's pane.
- A "needs you" card has a reply box. Type and press Enter or **Send**: the text goes to the
  agent with `hc send` (pasted, then Enter). Nothing is sent until you do.
- A done or idle card has **Close tab…**, which asks first (and says if the tab has other
  panes) and then closes the agent's tab.

## Keys (click Fleet first to give it the keyboard)

| Key | Does |
|---|---|
| arrows or `h` `j` `k` `l` | move the selection |
| `enter` | go to the selected agent |
| `a` | all projects / this project |
| `d` | hide or show done agents |

## Roles

A role tag comes from the start of the agent's name (its pane or tab name):

| Prefix | Role |
|---|---|
| `orch` | orchestrator |
| `arch-` | architect |
| `sec-` | security |
| `qa-` | QA |
| `r-` | reviewer |
| `b-` | builder |

So a tab named `b-wrapper-core` shows as a builder.

## Files

`main.js` is the mod; `fleet.svg` is its tab bar icon. The panel slot is the `fleet` block
in `layouts/brands.json`, the button and the toggle command (`my-tabs.fleet`) are in
`mods/my-tabs/main.js`, and the keys are in `keys.json` and `keys.mac.json`.
`scripts/herdr-sync.sh pull` installs it all.
