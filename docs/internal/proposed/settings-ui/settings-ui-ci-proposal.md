# Settings UI CI Contract (Proposal)

**Proposal - not enforced in this PR. No workflow or required check is added.**

This document sketches how the guarantees described in [Settings UI Standard](./settings-ui-standard.md) (correct registration/unregistration, correct group placement, a single core-rendered header, keyboard/ARIA behavior, and the narrow-width and light/dark cases) could be checked automatically. Nothing here is wired into CI; it is a plan to evaluate, not a commitment.


## Goals

- Catch, before merge, a settings page that breaks the contract in [Settings UI Standard](./settings-ui-standard.md): wrong group, a duplicated page title, an unlabelled control, or navigation that stops working at the keyboard.
- Keep the checks cheap enough for a small open-source project to actually run: most of them should be plain jsdom unit tests, reusing the harness already in `packages/core/src/setup-test-env.ts` and the existing specs (`settings-shell.test.ts`, `tabs/core-form-tabs.test.ts`).
- Make the small number of checks that need a real renderer (media queries, computed styles, screenshots) optional and clearly separated from the cheap ones, rather than blocking every contributor on a browser install.
- Give plugin authors, not just core maintainers, a way to run the same checks against their own settings page before they submit it to the marketplace.


## Suggested fixture plugin

A small, permanently-installed test plugin (not published to the marketplace) purpose-built to exercise registration:

```typescript
import { Plugin } from '@typora-community-plugin/core'
import { CiFixtureSettingTab, DuplicateNameSettingTab } from './settings'

export default class CiFixturePlugin extends Plugin {
  private tab?: CiFixtureSettingTab
  private duplicateTab?: DuplicateNameSettingTab

  onload() {
    this.tab = new CiFixtureSettingTab(this.app, this)
    this.registerSettingTab(this.tab)

    // Same visible name as `this.tab`, to assert duplicate names stay
    // independently selectable (see "Pages are tracked by instance" in
    // the standard doc).
    this.duplicateTab = new DuplicateNameSettingTab(this.app, this)
    this.registerSettingTab(this.duplicateTab)
  }

  // No onunload() override needed: `registerSettingTab()` registers the
  // disposer on this Component, so both pages are removed automatically
  // when the plugin unloads. A check should assert exactly that, rather
  // than requiring the fixture to unregister manually.
}
```

`CiFixtureSettingTab` renders one section with one of each control kind (`addCheckbox`, `addText`, `addSelect`, `addTextArea`, `addButton`) so a single fixture page exercises the labelling and layout checks below. `DuplicateNameSettingTab` reuses the same `name`, to assert the shell keys pages by instance, not by name.


## Proposed checks

| # | Check | Inputs | What is checked | Example failure message | How |
|---|---|---|---|---|---|
| 1 | Registration | Fixture plugin loaded into a `SettingsModal` | The fixture's page appears in the Community Plugins group, in registration order, with the plugin's page count reflected in the group's count badge | `Expected "Community Plugins" count to be 2, got 1: registerSettingTab() did not add a nav item for CiFixtureSettingTab` | jsdom unit test (extends the pattern in `settings-shell.test.ts`) |
| 2 | Unregistration | Fixture plugin loaded, then unloaded | Both fixture pages are removed from the nav; if one was open, the first remaining page of its group (or else the first page overall) opens instead | `Expected nav item "CI Fixture" to be removed after plugin unload, but it is still present` | jsdom unit test |
| 3 | Group placement | Fixture plugin (community) and a fixture core plugin (internal) each registering a page | A community plugin's page lands in Community Plugins; an internal plugin's page lands in Core Plugins, after the Core Plugins manager | `Expected CiFixtureSettingTab in group "community", found in "core-plugins"` | Static: assert the call site uses `Plugin.registerSettingTab()` vs. `InternalPlugin.registerSettingTab()` as declared; jsdom unit test for the resulting group |
| 4 | Header and no duplicate title | Any registered page, opened | The page header shows the correct group label and `tab.name`; the settings modal's main area has exactly one `<h1>` (the shared header's); the tab's own `containerEl` renders no heading/section-title whose text equals `tab.name` (i.e. it did not repeat the page title as its first `addSettingTitle()`) | `CiFixtureSettingTab renders its own "CI Fixture" section title, duplicating the shared page header` | jsdom unit test (same shape as the existing "does not render its own page title" test on `AboutTab`) |
| 5 | Keyboard and ARIA | The nav with 3+ registered pages | `<nav>` has an accessible name; each item is a real `<button>`; Arrow Down/Up, Home and End move focus correctly and clamp at the ends; the open page's button has `aria-current="page"`; a labelled control in the fixture page has `aria-labelledby`/`aria-describedby` pointing at real elements | `Arrow Down did not move focus from item 2 to item 3` | jsdom unit test (extends `settings-shell.test.ts`'s existing keyboard/ARIA tests) |
| 6 | Narrow width | The settings modal at a viewport narrower than 760px (pages) / 900px (plugin rows) | Standard-page rows drop to two columns with postfix controls on a second row; plugin-list rows drop to one column | `Row still uses the 3-column standard grid at 720px width` | Cannot be checked in jsdom (no layout engine). Needs a real browser (Playwright) taking a measured screenshot or reading computed styles, or a narrower static check: assert the SCSS breakpoint tokens (`$narrow: 760px` in `_settings-mixins.scss`, `900px` in `plugin-row.scss`) have not silently changed |
| 7 | Light/dark theme | The settings modal rendered once with a light Typora theme and once with a dark one | No hardcoded color regresses contrast in either theme; pills, badges and notices remain legible | `Pill text on background <color> fails contrast in the dark theme` | Runtime/native test (real Typora + a real theme, or a browser harness with the theme's CSS loaded); not meaningfully checkable in jsdom, which does not compute color contrast |
| 8 | Screenshot/DOM regression | A fixed set of pages (one core form page, Marketplace, Installed, the fixture community page) at a fixed viewport | Visual/DOM diff against a committed baseline, to catch unintended layout or copy changes | `Screenshot for "Plugin Marketplace" differs from baseline by 4.2% of pixels` | Runtime/native test (Playwright screenshot compare); expensive and flaky enough that it should stay opt-in, not required |

Checks 1-5 are jsdom-checkable today with the existing harness (`src/setup-test-env.ts`) and largely follow patterns already present in `settings-shell.test.ts` and `tabs/core-form-tabs.test.ts`. Checks 6-8 need either a real layout engine or a real theme and are proposed as native/runtime tests, run less often than the unit suite.


## Maintenance owner

Proposed: **core maintainers** own checks 1-5 as part of the existing Jest suite (they run wherever `packages/core` tests already run, no new infrastructure). Checks 6-8 stay optional; a **plugin author opts in** by running them against their own page before submitting to the marketplace, rather than core running them against every third-party plugin.


## Staged adoption path

1. **Advisory report.** Add checks 1-5 as Jest tests against the fixture plugin, run in the existing test job, reported but not required to pass (e.g. a separate `test:settings-ui-contract` script that CI runs and posts as a comment or job summary, without failing the build). Lets maintainers see how noisy the checks are against real plugins before anything blocks a merge.
2. **Opt-in plugin template check.** Offer the fixture plugin's tests as a copyable template (or a small exported test helper) that a community plugin can add to its own repository/CI to check its settings page against the same contract, entirely optional and outside this repository's CI.
3. **Required for core only.** Once the advisory report has run clean for a period, promote checks 1-5 to a required status check, but only for changes under `packages/core/src/ui/settings/`. Third-party plugin code is still never gated by this repository's CI.
4. **Optional for community plugins.** If the marketplace ever gains its own submission pipeline, checks 1-5 (and, if maintained, 6-8) could run there as an optional, non-blocking signal shown next to a plugin's listing, still never blocking installation or use.


## Non-goals

- Not a general accessibility auditor. These checks only cover the specific contract in the standard doc (grouping, header, labelling, keyboard nav), not full WCAG conformance of a plugin's own custom content.
- Not a design-review tool. Copy quality, icon choice, or whether a plugin's settings are well organized are not covered.
- Not a gate on plugin marketplace submission today. Nothing in this proposal changes how a plugin gets listed; adoption stage 4 is explicitly speculative and conditional on a marketplace pipeline that does not currently exist.
- Not required for community plugin code, ever, under the current adoption path (stage 3 scopes the required check to `packages/core` only).
- Not a performance or bundle-size check.
- Not a replacement for the runtime/native verification that already happens before a release; checks 6-8 supplement that, they do not replace it.
