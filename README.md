# Google Doodles GNOME Extension

A GNOME Shell extension that brings the latest [Google Doodles](https://doodles.google/) directly into your top panel.

## Features
- **Top Bar Indicator**: Displays a clean status icon in the GNOME panel.
- **Featured Doodle**: Shows the title and thumbnail preview of the latest doodle.
- **Direct Links**: Click on any doodle to open its official interactive story/page in your browser.
- **Recent List**: Quick access to recent doodles from the past week/month.
- **Auto-Refresh**: Periodically updates every 4 hours with an on-demand manual refresh button.

## Installation

1. Copy or symlink this directory to your GNOME extensions folder:
   ```bash
   mkdir -p ~/.local/share/gnome-shell/extensions
   ln -s /home/MyProjects/extension_doodles.google ~/.local/share/gnome-shell/extensions/google-doodles@extension.local
   ```

2. Enable the extension:
   ```bash
   gnome-extensions enable google-doodles@extension.local
   ```

3. If on **X11**, restart GNOME Shell by pressing `Alt + F2`, typing `r`, and hitting `Enter`.  
   If on **Wayland**, log out and log back in (or restart your session).
