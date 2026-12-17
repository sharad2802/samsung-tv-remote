#!/bin/bash
# Stops the background TV remote and removes it from login items.
LABEL="com.tvremote.server"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "TV remote stopped and removed from startup."
echo "Your pairing and settings are kept in ~/.tvremote (delete that folder to remove them)."
