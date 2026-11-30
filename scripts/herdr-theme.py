#!/usr/bin/env python3
"""Build Herdr Desktop's "omarchy" theme from a repo theme on computers without Omarchy.

    scripts/herdr-theme.py [theme]      (default: banana-blueberry)

Mirrors config/omarchy/hooks/theme-set.d/50-herdr-desktop, which does this on Omarchy
from the active theme. Without Omarchy there is no omarchy-theme-color, so every color
the hook uses must be set in the theme's colors.toml (both repo themes set them all).
Keep the two in step when the hook's color mapping changes.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib

repo = Path(__file__).resolve().parent.parent
name = sys.argv[1] if len(sys.argv) > 1 else 'banana-blueberry'
theme = repo / 'config/omarchy/themes' / name
app = Path(os.environ.get('HERDR_APP_HOME', Path.home() / '.config/herdr-app')).expanduser()

colors = tomllib.loads((theme / 'colors.toml').read_text())
colors.setdefault('cursor', colors['foreground'])  # ghostty.conf usually sets it below
need = ['background', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'foreground',
        'muted', 'bright_red', 'bright_green', 'bright_yellow', 'bright_blue',
        'bright_magenta', 'bright_cyan', 'bright_foreground', 'selection_background',
        'darker_background', 'dark_background', 'lighter_background', 'dark_foreground',
        'accent']
missing = [key for key in need if key not in colors]
if missing:
    sys.exit(f'{theme}/colors.toml lacks {", ".join(missing)} (Omarchy would derive them)')

slots = need[:16]
palette = [colors[key] for key in slots]
terminal = {'background': colors['background'], 'foreground': colors['foreground'],
            'selection': colors['selection_background'], 'cursor': colors['cursor']}

ghostty = theme / 'ghostty.conf'
if ghostty.is_file():
    text = ghostty.read_text()
    for index, value in re.findall(r'^\s*palette\s*=\s*(\d+)\s*=\s*(#[a-fA-F0-9]{6})\s*$', text, re.M):
        if 0 <= int(index) < 16:
            palette[int(index)] = value
    keys = {'background': 'background', 'foreground': 'foreground',
            'selection-background': 'selection', 'cursor-color': 'cursor'}
    for key, value in re.findall(r'^\s*(background|foreground|selection-background|cursor-color)\s*=\s*(#[a-fA-F0-9]{6})\s*$', text, re.M):
        terminal[keys[key]] = value

ui = {
    'canvas': colors['darker_background'], 'chrome': colors['dark_background'],
    'surface': colors['lighter_background'], 'popover': colors['background'],
    'raised': colors['lighter_background'], 'hover': colors['selection_background'],
    'selected': colors['selection_background'], 'border': colors['lighter_background'],
    'input': colors['muted'], 'foreground': colors['foreground'],
    'muted': colors['dark_foreground'], 'dim': colors['muted'],
    'accent': colors['accent'], 'accent_foreground': colors['background'],
    'solid': colors['accent'], 'solid_foreground': colors['background'],
    'selection': colors['selection_background'], 'working': colors['yellow'],
    'blocked': colors['red'], 'done': colors['green'], 'idle': colors['muted'],
    'unknown': colors['muted'],
}
result = {**terminal, 'ansi': palette, 'colors': ui}
for value in [*terminal.values(), *palette, *ui.values()]:
    if not re.fullmatch(r'#[a-fA-F0-9]{6}', value):
        raise ValueError('Invalid Herdr theme color: ' + value)

settings_path = app / 'settings.json'
settings = json.loads(settings_path.read_text()) if settings_path.exists() else {}
settings['theme'] = 'omarchy'


def write_json(path, value):
    data = json.dumps(value, indent=2) + '\n'
    if path.exists() and path.read_text() == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.' + path.name, dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as stream:
            stream.write(data)
        os.chmod(tmp, path.stat().st_mode & 0o777 if path.exists() else 0o644)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


write_json(app / 'themes/omarchy.json', result)
write_json(settings_path, settings)
if (app / 'herdr-app.sock').exists() and shutil.which('herdr-app'):
    subprocess.run(['herdr-app', 'do', 'app.theme', '--name', 'omarchy'],
                   check=True, timeout=5, stdout=subprocess.DEVNULL)
print(f'Herdr theme "omarchy" built from {name}')
