# Settings UI Standard

This document describes the shared structure of the settings modal: the navigation hierarchy, the page header, the layout core-owned pages get automatically, and the pattern used by the two plugin-list pages. It is a reference for anyone touching `packages/core/src/ui/settings/`, and for plugin authors who want to understand what the modal renders for them versus what their `SettingTab` controls.

**Status:** proposed standard. It describes the behavior implemented in `packages/core/src/ui/settings/`; adopting it as the rule for future settings pages is the proposal. See the [folder README](./README.md).

For the plugin-facing API (`registerSettingTab()`, `addSetting()`, `SettingItem` methods), see [Settings Tab](../../../en-us/dev-guide/3-settings-ui.md).


## Purpose and scope

The settings modal (`SettingsModal` in `settings-modal.ts`) is one dialog with a navigation sidebar and a single content area. It hosts:

- Four built-in core pages: File & Link, Appearance, Hotkey, About.
- Two plugin-management pages: Plugin Marketplace, Installed Plugins.
- The Core Plugins manager, plus one page per enabled core (internal) plugin that registers one (e.g. Workspace).
- One page per enabled community plugin that registers one.

The modal (`SettingsShell` in `settings-shell.ts`) owns navigation, grouping, the page header and the active-tab lifecycle. A `SettingTab` only owns what it renders inside its own `containerEl`: sections, rows and controls.

This standard covers the shell and the two built-in list pages. It does not define a plugin manifest icon field or any new public plugin API; see [Out of scope / follow-ups](#out-of-scope--follow-ups).


## Navigation hierarchy

The navigation (`<nav>` landmark, `typ-settings-nav`) is organized into four groups, always in this order:

1. **Core** - File & Link, Appearance, Hotkey, About.
2. **Plugins** - Plugin Marketplace, Installed Plugins.
3. **Core Plugins** - the Core Plugins manager page, followed by the settings page of each enabled core plugin that registers one (via `InternalPlugin.registerSettingTab()`), in registration order.
4. **Community Plugins** - the settings page of each enabled community plugin that registers one (via `Plugin.registerSettingTab()`), in registration order.

Groups are identified by `SettingsGroupId` (`'core' | 'plugins' | 'core-plugins' | 'community'`) in `settings-shell.ts`.

A few rules:

- **Any group with no pages is hidden entirely** (its title and section are not rendered). In practice only Community Plugins can ever be empty: the four Core pages and two Plugins pages are always registered, and the Core Plugins manager itself always registers into Core Plugins, so that group always has at least one page.
- **The Community Plugins group additionally shows a count**, next to its title, of the number of *registered settings pages* in that group, not the number of installed or enabled community plugins. A plugin that registers two pages counts twice; an installed-but-disabled plugin counts zero, since disabling a plugin unloads it, which runs the disposer `registerSettingTab()` registered and removes its page(s).
- **The Installed Plugins nav item shows a badge** with the number of pending plugin updates, but only when that number is known (the catalog has loaded release stats) and non-zero. While updates are unknown, loading, or zero, there is no badge. No other built-in page currently sets a badge, though the API (`SettingsShell.setBadge()`) is not restricted to it.
- **Pages are tracked by instance**, not by name, so two pages with the same visible name (e.g. two plugins both named "My Plugin") are both selectable and stay independently active; nothing about the navigation depends on names being unique.

### Registering a page

| Caller | Method | Target group |
|---|---|---|
| `Plugin` (community plugin) | `registerSettingTab(tab)` -> `SettingsModal.addTab(tab)` | Community Plugins |
| `InternalPlugin` (core plugin) | `registerSettingTab(tab)` -> `SettingsModal.addCorePluginTab(tab)` | Core Plugins |

Both `addTab()` and `addCorePluginTab()` return a function that unregisters the page. `Plugin.registerSettingTab()` and `InternalPlugin.registerSettingTab()` hand that disposer to the owning component's `register()`, so the page is removed automatically when the plugin unloads (see [Where your page appears](../../../en-us/dev-guide/3-settings-ui.md#where-your-page-appears)). `InternalPlugin.registerSettingTab()` additionally defers the actual registration by one tick (`setTimeout`).

Unregistering a page removes its navigation item and, if it was the open page, opens the first remaining page of the same group, or else the first page overall.


## Page structure

### Header: category and title, no subtitle

The modal renders one header per page, above the page's own content:

```text
<GROUP NAME>
<Page title>
```

The category line is the label of the page's group (e.g. "Core", "Community Plugins"); the title is an `<h1>` set to `tab.name`, re-read every time the page is opened. There is no subtitle slot.

**A `SettingTab` must not render its own page title.** The header already shows `tab.name`; a first `addSettingTitle()` call repeating the page name would produce a duplicate heading. (The built-in About page used to do exactly this before the redesign; it now starts straight with its first setting row.)

### Sections and rows

Inside a page, `addSettingTitle(text)` adds a section heading, and `addSetting(build)` adds one row built through the `SettingItem` builder API (`addName`, `addDescription`, `addCheckbox`, `addText`, `addSelect`, `addButton`, `addTag`, ... - unchanged; see [Settings Tab](../../../en-us/dev-guide/3-settings-ui.md)). Both are available on every `SettingTab`, core or community.

### Standard vs. community row layout

Core-owned pages (the four Core pages, the two Plugins pages, the Core Plugins manager, and every core plugin's own page) opt into the class `typ-setting-tab--standard`. That layout:

- Bounds the page to a maximum width (list pages that need the full width, Plugin Marketplace and Installed Plugins, additionally opt into `typ-setting-tab--wide`, which lifts the bound).
- Right-aligns the row's controls in a dedicated column, with checkboxes rendered as switches.
- Styles section titles and row spacing consistently.

Only core code sets `standard: true` when registering a tab (`SettingsShell.add(tab, group, { standard: true })`); a community plugin page never gets it, however it registers. A community page keeps `SettingItem`'s own layout: `addCheckbox()` places the checkbox **before** the name (in the row's "prefix" control slot); `addText()`, `addSelect()` and `addButton()` place their control **after** the name (in "postfix"). Nothing about the public `SettingItem` API changes between the two layouts; only the surrounding CSS differs.

### Plugin list row pattern

Plugin Marketplace and Installed Plugins share one compact row pattern (`createPluginRow()` in `plugin-row.ts`), independent of the standard-row layout above:

1. **Heading line**: name + status pills. The actions (toggle, buttons, and a short reason when an action is unavailable) sit in a right-hand column that spans the whole text block, so they never push the facts line down.
2. **Facts line**, directly under the name, in the style of a plugin's own settings header: `By <author> · Installed <version> · Latest <version> · Last updated <date> · ... · GitHub`. Each fact is a label with a bold value, separated by `·`; the repository link reads "GitHub" and uses the accent (link) color. Plugin Marketplace shows author, installed version (when installed), latest version, last updated, size, downloads, OS and GitHub; Installed Plugins shows author, installed version, latest version, last updated, OS, location and GitHub (size and downloads are marketplace facts). A fact that is unknown or missing is omitted, never rendered as `0` or a placeholder. The line wraps only when the facts do not fit, and a wrapped line never starts with a separator.
3. **Links line**: "View README" (lazy-loaded) and, for installed plugins, "Open local folder", as accent-colored links.
4. **Description**: the plugin's description text.

This pattern is internal to the two built-in list pages; it is not part of the public plugin API and a community plugin cannot opt into it.


## Ownership map

| Element | Core owns | Plugin supplies |
|---|---|---|
| Modal shell, title bar ("Global Settings" / "Vault Settings") | Yes | - |
| Navigation groups, their fixed order, and hiding an empty group | Yes | - |
| Nav item icon | Yes - assigned by the code that registers the tab; a community page always gets the same generic icon | No per-plugin icon (no manifest icon field) |
| Nav item label | Rendered from `tab.name`, re-read on every open | `name` getter |
| Nav item badge (e.g. pending-update count) | Yes, via `SettingsShell.setBadge()` | - |
| Community group's page count | Yes | - |
| Page header (category line + `<h1>` title) | Yes, rendered once per page open | Must not render its own copy |
| Page subtitle | Not supported | - |
| Section titles | Core styles them (further, on standard pages) | Plugin calls `addSettingTitle()` |
| Setting rows and their controls | Core builds the row shell and applies accessible labelling | Plugin calls `addSetting()` and the `SettingItem` builder methods |
| Standard core layout (bounded width, right-aligned controls, switches) | Applied only when the tab is registered with `standard: true` (core-owned pages only) | Community pages keep their own layout |
| Plugin-list row pattern (Marketplace/Installed) | Internal to those two pages | - |
| Settings values, persistence, defaults | - | Plugin owns via `PluginSettings` / `registerSettings()` |


## Wireframes

Placeholders only; no real page content, plugin names, or version numbers.

### 1. A simple core form page

```text
+----------------+---------------------------------------------+
| Core           | CORE                                         |
| > <Page title> | <Page title>                                 |
|   <Nav item>   |                                               |
|   <Nav item>   |   <Section title>                            |
|                |   -------------------------------------------|
| Plugins        |   <Setting name>                    [toggle] |
|   <Nav item>   |   <Setting description>                      |
|   <Nav item>   |   -------------------------------------------|
|                |   <Setting name>                    [toggle] |
| Core Plugins   |   <Setting description>                      |
|   <Nav item>   |   -------------------------------------------|
|                |                                               |
| Community      |   <Section title>                            |
| Plugins (3)    |   -------------------------------------------|
|   <Nav item>   |   <Setting name>                [<value> v]  |
|   <Nav item>   |   -------------------------------------------|
|   <Nav item>   |                                               |
+----------------+---------------------------------------------+
```

### 2. Plugin Marketplace

```text
+----------------+---------------------------------------------------------+
| Core           | Plugins                                                  |
| Plugins        | Plugin Marketplace                                       |
| > Plugin       |                                                           |
|   Marketplace  |   [Downloader v]              [GitHub proxy v]           |
|   Installed    |   (i) <install location note>                            |
|   Plugins      |                                                           |
| Core Plugins   |   Plugin List                    <N> of <M> plugins [Refresh] |
|   <Nav item>   |                                                           |
| Community      |   [Search plugins.........] [Show: v]  [Sort: v]         |
| Plugins (3)    |   -----------------------------------------------------  |
|                |   <Plugin name> [Installed globally] [Enabled] [Manage] |
|                |   By <author> · Installed <v> · Latest <v> ·            |
|                |   Last updated <date> · Size <n> · Downloads <n> ·      |
|                |   OS <icons> · GitHub                                    |
|                |   View README   Open local folder                        |
|                |   <plugin description>                                   |
|                |   -----------------------------------------------------  |
|                |   <Plugin name>                   | [Install globally]   |
|                |   By <author> · Latest <v> · ...  | [Install for this    |
|                |   View README                     |  folder]             |
|                |   <plugin description>            |  <reason, if any>    |
+----------------+---------------------------------------------------------+
```

### 3. Installed Plugins

```text
+----------------+---------------------------------------------------------+
| Core           | Plugins                                                  |
| Plugins        | Installed Plugins                                        |
|   Plugin       |                                                           |
|   Marketplace  |   <N> installed   <N> pending updates   [Browse marketplace] |
| > Installed    |                                                           |
|   Plugins (2)  |   Plugin List                            <N> of <M> shown |
| Core Plugins   |                                                           |
|   <Nav item>   |   [Search.................] [Show: v]                   |
| Community      |   -----------------------------------------------------  |
| Plugins (3)    |   <Plugin name> [Enabled]      [toggle] [trash icon]   |
|                |   [Update available]           [Update to <ver>]       |
|                |   By <author> · Installed <v> · Latest <v> ·            |
|                |   Last updated <date> · OS <icons> ·                    |
|                |   Location <Global|This folder> · GitHub                 |
|                |   View README   Open local folder                        |
|                |   <plugin description>                                   |
+----------------+---------------------------------------------------------+
```

### 4. A plugin-provided settings page

```text
+----------------+---------------------------------------------------------+
| Core           | COMMUNITY PLUGINS                                        |
| Plugins        | <Plugin name>                                            |
| Core Plugins   |                                                           |
| Community      |   <Section title>                                        |
| Plugins (1)    |   -----------------------------------------------------  |
| > <Plugin name>|   [toggle] <Setting name>                                |
|                |            <Setting description>                         |
|                |   -----------------------------------------------------  |
|                |   <Setting name>                          [<value> v]    |
|                |                                                           |
+----------------+---------------------------------------------------------+
```

Core renders: the nav item (icon, label, group placement), the category line "Community Plugins", and the `<h1>` title "\<Plugin name\>". Everything below the header, including the section title, both rows and their controls, is rendered by the plugin's own `onshow()` through `addSettingTitle()` / `addSetting()`. Note the checkbox sits before the name, the community-page default; a core-owned page would put it after the name as a right-aligned switch instead (compare wireframe 1).


## Responsive and keyboard/accessibility behavior

**Responsive.** Below a 760px viewport width, the navigation sidebar narrows and standard-page rows drop from a three-column grid (info / prefix control / postfix controls) to two columns, with the postfix controls (buttons, text inputs, selects) moving to a second row, left-aligned; a row's switch or checkbox stays beside the name. Below a 900px viewport width, plugin-list rows (Marketplace/Installed) switch to a single column: name, facts, links and description, then the actions, left-aligned.

**Keyboard and structure.** The navigation is a `<nav>` landmark with an accessible name, containing `<button>` elements; the open page's button carries `aria-current="page"`. With focus on a nav item, Arrow Down/Up move focus to the next/previous item (clamped at the ends, no wrapping), and Home/End jump to the first/last item; these keys only act while focus is already on a nav item.

**Labelling.** `SettingContainer.addSetting()` automatically gives an unlabelled `<input>` or `<select>` placed in a row's controls the row's name as `aria-labelledby`, and its first description (if any) as `aria-describedby`, provided the row has a non-empty name and the control does not already declare `aria-label`/`aria-labelledby` itself. This applies identically on community and core pages. It does not apply to a `<textarea>` added via `addTextArea()` (which is placed in the row's info area, not its controls) or to buttons; plugin authors that use those, or that build a control outside the row's controls container, should still set their own accessible name where the visible label is not enough.

**Notices and status.** Loading and error states in the two list pages (`typ-settings-notice`) use `role="status"` for informational text and `role="alert"` for errors; empty-result states use `role="status"`.


## Theming

The settings modal reads Typora's own CSS custom properties (`--bg-color`, `--primary-color`, `--side-bar-bg-color`, `--active-file-bg-color`, `--item-hover-bg-color`, and others) for surfaces, accents and hover/active states, and layers a small set of theme-neutral, translucent gray tints (`--typ-settings-line`, `--typ-settings-fill`, etc., defined on `.typ-settings-modal`) for borders, fills and pills that need to read on both light and dark themes without their own light/dark branches. There is no separate dark-mode stylesheet for the settings modal; it relies entirely on Typora's theme variables plus those neutral tints.


## Parity: what changed on each built-in page

For each redesigned built-in page: the controls/actions it keeps, the UI that is intentionally new in this redesign, and behavior that is explicitly unchanged.

| Page | Kept | Intentional new UI | Unchanged behavior |
|---|---|---|---|
| File & Link | Link section (open Markdown links in current window, Markdown link without extension); Quick Open section (quick open in current window, ignore-folder glob with its toggle) | None; content is identical, it now sits inside the shared standard layout/header | Setting keys and defaults unchanged (`openLinkInCurrentWin`, `mdLinkWithoutExtension`, `quickOpenInCurrentWin`, `ignoreFile`, `ignoreFileGlob`) |
| Appearance | File Explorer section (show unsupported file); Search section (keep search results, show full path, advanced search mode); Advanced section (show ribbon) | None; content unchanged | Setting keys and defaults unchanged (`showNotSupportedFile`, `keepSearchResult`, `showSearchResultFullPath`, `advancedSearchMode`, `showRibbon`) |
| Hotkey | Per-command row: current hotkey as a removable tag, or an "assign hotkey" button that then waits for a keypress | Commands are now split into "Core commands" and "Plugin commands" sections (previously one flat list); the remove and assign controls now carry accessible labels naming the command and hotkey | Hotkeys are still written via `commands.setCommandHotkey()`; removing a hotkey has no confirmation, as before |
| About | Project name, description, version, build time, author and homepage links; expandable Changelog; manual Update button; Language select; a Debug Download URL field in dev/debug builds only | The page no longer renders its own section title repeating "About" (the shared header now provides it) | Update is still a manual, explicit action, there is no background or proactive update check; installing a core update still requires relaunching Typora |
| Plugin Marketplace | Downloader select (Node builds only) and GitHub proxy select; install-location notice; search; per-plugin install action(s); expandable README; refresh action | A Show filter (All/Available/Installed/Unsupported) and a Sort select (Catalog order/Recently updated/Most downloaded) replace the previous pair of icon toggle buttons for sorting; a visible result count; "Manage" jumps an installed plugin straight to Installed Plugins filtered to it; "Open local folder" link on installed rows; the folder-install button is now shown (disabled, with an explanatory note) rather than hidden when unavailable; unsupported-platform plugins show a disabled install button and a platform note instead of being skipped; metadata is one facts line (`By <author> · Installed <v> · Latest <v> · ... · GitHub`) directly under the name, showing only the facts that exist; installed rows say where they are installed in their pill | Installing to "this folder" is still gated on a folder-specific config existing; installing a plugin still does not enable it, enabling remains a separate step; the README is still fetched lazily and its cache still clears when the Github proxy changes |
| Installed Plugins | Search; per-plugin enable/disable toggle; uninstall action; update-to-version action when a newer catalog version is available | A summary line (installed count, pending-update count or a checking/unknown state with Retry, and a "Browse marketplace" shortcut); a Show filter (All/Updates available/Enabled/Disabled/Global/This folder); a shown-count text; an "Open local folder" link on every row and a "View README" link when the catalog lists the plugin (neither link existed on this page before); a "Local" pill for an installed plugin the catalog does not list; a nav badge showing the pending-update count | Uninstall still has no confirmation dialog, as before; enabling, disabling, updating and uninstalling still call the same plugin-manager methods |
| Core Plugins | One row per internal plugin: name, description, enable/disable checkbox | Row content is unchanged. The manager page's own nav item moved from the flat Core list (where it previously sat) into the Core Plugins group, ahead of the pages core plugins register into that same group | Enabling/disabling still calls the same internal-plugin-manager methods |
| Workspace (core plugin page) | Hide extension in file tab, use a blank new tab, and auto-swap-panes toggles | The page already had its own nav entry under a "Core Plugins" heading before this redesign (the old modal inserted core-plugin pages ahead of the last group title in the DOM); what's new is that it is now a real, focusable `<button>` with an icon and gets the shared category+title header, instead of a plain non-interactive-styled element with no header | Setting keys/defaults unchanged (`hideExtensionInFileTab`, `useBlankNewTab`, `useAutoSwap`); `rightSplitWidth` is still not exposed on this page |

The navigation hierarchy itself changed as part of this redesign. Previously, the seven core and plugin-management pages (File & Link, Appearance, Hotkey, the Core Plugins manager, Plugin Marketplace, Installed Plugins, About) all lived in one flat "Core" list; a "Core Plugins" heading and a "Community Plugins" heading existed below that list (for core-plugin and community-plugin pages to be inserted under), but the Core Plugins manager itself was not under its own heading, and both headings stayed visible even when empty. Nav items were plain, non-focusable elements, and there was no shared page header, so pages that wanted a title had to render one themselves. What's new: splitting the flat Core list into separate Core and Plugins groups, moving the Core Plugins manager into its own group, hiding a group when it has no pages, the keyboard-navigable `<nav>` of buttons, and the shared header described above.


## Out of scope / follow-ups

- **Proactive core-update detection.** The About page's Update button remains a manual, explicit action; there is no background check for a new core release.
- **CI enforcement of this standard.** See the proposal in [Settings UI CI Contract (Proposal)](./settings-ui-ci-proposal.md). Nothing in this PR adds a workflow or required check.
- **A plugin manifest icon field.** Not added in this pass. Community plugin pages continue to use one generic nav icon; there is no way for a plugin to supply its own.


## Screenshots

Captured from the real app (Typora 1.14.10 on Windows) running a development build of this branch (`node build.js` in `packages/core`) against a disposable test folder that uses folder-specific settings, hence the "Vault Settings" title. Development builds register two `Test:` pages under Community Plugins; they were removed with `SettingsModal.removeTab()` before capture. The About capture shows the Debug Download URL row, which only development and debug builds render. "Local Settings Fixture" and "Test Driver Fixture" are local test plugins, and the "Update available" state on Installed Plugins was produced by lowering an installed plugin's version in the test profile.

| | |
|---|---|
| ![File & Link: a core form page](../../../assets/settings/settings-file-link.png) | ![Hotkey: core and plugin commands](../../../assets/settings/settings-hotkey.png) |
| File & Link: a core form page | Hotkey: core and plugin commands |
| ![About](../../../assets/settings/settings-about.png) | ![Core Plugins manager](../../../assets/settings/settings-core-plugins.png) |
| About (development build) | Core Plugins manager |
| ![Workspace: a core plugin page](../../../assets/settings/settings-workspace.png) | ![A community plugin page](../../../assets/settings/settings-community-page.png) |
| Workspace: a core plugin page | A community plugin page under the core-rendered header |
| ![Plugin Marketplace](../../../assets/settings/settings-marketplace.png) | ![Installed Plugins with a pending update](../../../assets/settings/settings-installed-update.png) |
| Plugin Marketplace | Installed Plugins with a pending update |
