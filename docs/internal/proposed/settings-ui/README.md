# Settings UI: proposed standard

This folder collects the design material for the settings modal redesign: the standard it follows, a CI contract that could enforce it, and the browser prototype it was built from. It is **proposal material for maintainers**, kept out of the user and developer guides until the project decides to adopt it.

The redesign itself (navigation groups, core-rendered page header, standard form layout for core pages, compact plugin rows) is implemented in `packages/core/src/ui/settings/`. Plugin authors only need the [Settings Tab guide](../../../en-us/dev-guide/3-settings-ui.md), which explains where a plugin's page appears.


## Contents

| File | What it is | Status |
| --- | --- | --- |
| [settings-ui-standard.md](./settings-ui-standard.md) | Navigation hierarchy, page structure, ownership map (core vs plugin), placeholder wireframes, responsive/keyboard/accessibility behavior, theming, per-page parity table, real-app screenshots | Describes the implemented behavior; proposed as the project standard |
| [settings-ui-ci-proposal.md](./settings-ui-ci-proposal.md) | How the standard could be checked automatically: fixture plugin, 8 checks, jsdom vs runtime, owner, staged adoption, non-goals | **Proposal only**; nothing is enforced, no workflow is added |
| [prototype/settings-ui-prototype-v7.html](./prototype/settings-ui-prototype-v7.html) | Self-contained browser prototype (open directly; fictional sample data; simulated actions) | Visual reference |
| [prototype/design-notes.md](./prototype/design-notes.md) | Decisions the prototype settled, preview-only parts, and where the implementation differs | Reference |
| [zh-cn/](./zh-cn/) | Simplified Chinese versions of the standard and the CI proposal | Translation |

Real-app screenshots live in [`docs/assets/settings/`](../../../assets/settings/).


## What is decided vs proposed

- **Implemented in this change**: everything the standard describes, including the four navigation groups, the core-rendered category and title, the standard layout for core pages, the plugin list rows, the update badge, and Hotkey grouping.
- **Proposed, not decided**: adopting the standard as the rule for future settings pages, and any CI enforcement (see the CI proposal's staged adoption path).
- **Out of scope**: proactive core-update detection, and a plugin manifest icon field.
