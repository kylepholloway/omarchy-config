#!/usr/bin/env python3
"""Name the Skillshare panel "Skills", with the tab bar's book icon (docs/skills.md).

The panel's files belong to Skillshare, and its updates replace them, so this patches the
installed copy instead of keeping a fork. Safe to run again: herdr-sync.sh pull runs it, and
so should you after `skillshare plugin update skillshare -g` or the panel's Update panel.
"""
import os
import sys

home = os.environ.get("HERDR_APP_HOME", os.path.expanduser("~/.config/herdr-app"))
path = os.path.join(home, "mods/skillshare/main.js")
if not os.path.exists(path):
    sys.exit(0)

OLD = ('.child(image("mods/skillshare/mark.svg").w(18).h(18).flex_none())\n'
       '        .child(div().flex_none().text_size(S().title).font_semibold().child("skillshare"))')
NEW = ('.child(svg("mods/my-tabs/skills.svg").w(16).h(16).flex_none().text_color(t.foreground))\n'
       '        .child(div().flex_none().text_size(S().title).font_semibold().child("Skills"))')

src = open(path, encoding="utf-8").read()
if NEW in src:
    print("skillshare panel: already named Skills")
elif OLD in src:
    open(path, "w", encoding="utf-8").write(src.replace(OLD, NEW, 1))
    print("skillshare panel: named Skills")
else:
    print("skillshare panel: header changed upstream; rename not applied (see docs/skills.md)")
