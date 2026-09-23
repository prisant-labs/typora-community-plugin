# Settings UI prototype (v7): design notes

`settings-ui-prototype-v7.html` is the browser prototype the settings redesign was built from. It is a single self-contained file: open it directly in a browser. It makes no network requests and changes nothing on disk. Every plugin, version, count, README excerpt and example command in it is a fictional sample, and every action (install, update, uninstall, enable, open folder) is simulated in memory.

The prototype is a **visual reference**, not a specification of behavior. Where the prototype and the shipped code differ, the code and the [Settings UI Standard](../settings-ui-standard.md) are authoritative.


## Decisions the prototype settled

- **Four navigation groups**, in order: Core, Plugins, Core Plugins, Community Plugins. About belongs to Core. The Community Plugins group shows a count of settings pages.
- **Category above title, no subtitle.** Each page starts with a small category line and one title; the one-line page subtitles of earlier explorations were dropped.
- **Line icons for the navigation** (file and link, half-filled circle for appearance, command key for hotkeys, info for About, storefront for the marketplace, package for installed plugins, four modules for core plugins, split window for Workspace). Community plugin pages use one generic icon because plugin manifests have no icon field.
- **Right-aligned controls in a bounded form column** for core pages.
- **Compact plugin rows** (the only row layout): name and status pills, with the actions in a right-hand column that spans the text block; directly under the name, one facts line in the style of a plugin's own settings header (`By <author> · Installed <v> · Latest <v> · Last updated <date> · ... · GitHub`, bold values, `·` separators, a blue "GitHub" link); one line with View README and Open local folder; then the description. The facts and link lines wrap only when there is not enough width, and a wrapped line never starts with a separator. Marketplace rows show size and downloads; Installed rows show the install location instead.
- **Marketplace controls**: downloader and GitHub proxy under the page header with info tooltips; Refresh in the Plugin List heading; Search, Show and Sort directly above the list; the selected Show and Sort values are the only sort indicator.
- **Installed summary** with an installed count and a pending-update count, and an update badge on the Installed Plugins navigation item.
- **Unavailable actions are explained**, not hidden: an unsupported platform or an unavailable folder install shows a disabled action with a short reason.


## Preview-only parts (not shipped)

- The **settings location selector** in the top bar ("Global settings" / "This folder's settings"). The real modal selects folder-specific settings automatically when the opened folder contains `.typora`, and the existing "Use vault settings" / "Use global settings" commands switch between them. No new switch was added.
- **Sample data** of every kind, including "example" hotkey rows for enabled plugins; the real Hotkey page lists live registered commands.
- The **folder path dialog** with a copyable sample path. The real Open local folder action opens the plugin's installed directory with the system file manager.
- The **uninstall confirmation dialog**. The real Installed Plugins page keeps the existing behavior (no confirmation).
- Toast messages that describe simulated actions.


## Boundaries

- **Core updates**: About keeps its manual Update button, which checks for a release when clicked. The prototype does not show a proactive "core update available" notice, and proactive detection is out of scope.
- **Differences in the shipped implementation**:
  - Status pills keep the theme's text color on a tinted background, so they stay readable in dark themes.
  - The page header is a `<div>`, because Typora's stylesheet positions `<header>` elements globally.
  - Dates use the UI language's short format (for example "Sep 23, 2026"), and blue links use the Typora theme's accent color.
