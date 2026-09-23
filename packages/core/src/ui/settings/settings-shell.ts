import { navIcon, smallIcon, type NavIconName } from './settings-icons'


/**
 * Navigation groups of the settings modal, in display order.
 *
 * - `core`: core settings pages (File & Link, Appearance, Hotkey, About)
 * - `plugins`: plugin management (Plugin Marketplace, Installed Plugins)
 * - `core-plugins`: the core plugin manager and pages of enabled core plugins
 * - `community`: pages registered by enabled community plugins
 */
export type SettingsGroupId = 'core' | 'plugins' | 'core-plugins' | 'community'

export const SETTINGS_GROUPS: readonly SettingsGroupId[] = ['core', 'plugins', 'core-plugins', 'community']

/**
 * The part of `SettingTab` the shell relies on.
 */
export interface ShellTab {
  readonly name: string
  containerEl: HTMLElement
  show(): void
  hide(): void
}

export interface SettingsShellLabels {
  /** Accessible name of the navigation landmark. */
  nav: string
  groups: Record<SettingsGroupId, string>
  /** Accessible description of the community page count. */
  communityCount(count: number): string
}

export interface ShellTabOptions {
  icon?: NavIconName
  /**
   * Apply the core form layout (bounded width, right-aligned controls).
   * Only for core-owned pages; community plugin pages keep their own layout.
   */
  standard?: boolean
}

export interface NavBadge {
  text: string
  /** Accessible text announced with the navigation item. */
  label: string
}

export const STANDARD_TAB_CLASS = 'typ-setting-tab--standard'

interface Registration<T> {
  tab: T
  group: SettingsGroupId
  itemEl: HTMLButtonElement
  badgeEl: HTMLElement
}

interface GroupElements {
  el: HTMLElement
  itemsEl: HTMLElement
  countEl: HTMLElement
}

let shellCount = 0


/**
 * Owns the settings navigation, the shared page header and the active tab.
 *
 * Tabs are identified by instance, so duplicate or unusual names are safe.
 */
export class SettingsShell<T extends ShellTab = ShellTab> {

  readonly navEl: HTMLElement
  readonly mainEl: HTMLElement

  activeTab: T | undefined

  private readonly headerEl: HTMLElement
  private readonly categoryEl: HTMLElement
  private readonly titleEl: HTMLElement
  private readonly groupEls = {} as Record<SettingsGroupId, GroupElements>
  private readonly registrations = new Map<T, Registration<T>>()

  constructor(private readonly labels: SettingsShellLabels) {
    const id = `typ-settings-${++shellCount}`

    this.navEl = document.createElement('nav')
    this.navEl.className = 'typ-sidebar typ-settings-nav'
    this.navEl.setAttribute('aria-label', labels.nav)

    for (const group of SETTINGS_GROUPS) {
      const el = document.createElement('section')
      el.className = 'typ-nav__group'
      el.dataset.group = group

      const titleEl = document.createElement('div')
      titleEl.className = 'typ-nav__group-title'
      titleEl.id = `${id}-group-${group}`

      const labelEl = document.createElement('span')
      labelEl.className = 'typ-nav__group-label'
      labelEl.textContent = labels.groups[group]

      const countEl = document.createElement('span')
      countEl.className = 'typ-nav__group-count'
      countEl.hidden = true

      titleEl.append(labelEl, countEl)
      el.setAttribute('aria-labelledby', titleEl.id)

      const itemsEl = document.createElement('div')
      itemsEl.className = 'typ-nav__group-items'

      el.append(titleEl, itemsEl)
      this.navEl.append(el)
      this.groupEls[group] = { el, itemsEl, countEl }
    }

    this.mainEl = document.createElement('div')
    this.mainEl.className = 'typ-main typ-settings-main'

    // Not a <header>: Typora's own stylesheet positions `header` elements globally.
    this.headerEl = document.createElement('div')
    this.headerEl.className = 'typ-settings-page-header'
    this.categoryEl = document.createElement('div')
    this.categoryEl.className = 'typ-settings-page-header__category'
    this.titleEl = document.createElement('h1')
    this.titleEl.className = 'typ-settings-page-header__title'
    this.headerEl.append(this.categoryEl, this.titleEl)
    this.headerEl.hidden = true
    this.mainEl.append(this.headerEl)

    this.navEl.addEventListener('click', this.onNavClick)
    this.navEl.addEventListener('keydown', this.onNavKeydown)

    this.updateGroups()
  }

  /**
   * Register a tab in a navigation group. Returns a disposer that removes it.
   */
  add(tab: T, group: SettingsGroupId, options: ShellTabOptions = {}) {
    if (this.registrations.has(tab)) {
      return () => this.remove(tab)
    }

    const itemEl = document.createElement('button')
    itemEl.type = 'button'
    itemEl.className = 'typ-nav__item'
    itemEl.dataset.name = tab.name
    itemEl.title = tab.name

    const labelEl = document.createElement('span')
    labelEl.className = 'typ-nav__label'
    labelEl.textContent = tab.name

    const badgeEl = document.createElement('span')
    badgeEl.className = 'typ-nav__badge'
    badgeEl.hidden = true

    itemEl.append(
      navIcon(options.icon ?? (group === 'community' ? 'plugin' : 'core-plugin')),
      labelEl,
      badgeEl,
    )

    if (options.standard) {
      tab.containerEl.classList.add(STANDARD_TAB_CLASS)
    }

    this.groupEls[group].itemsEl.append(itemEl)
    this.registrations.set(tab, { tab, group, itemEl, badgeEl })
    this.updateGroups()

    return () => this.remove(tab)
  }

  /**
   * Unregister a tab. When it is the active tab, the first remaining tab of the
   * same group (or else the first tab overall) is opened.
   */
  remove(tab: T) {
    const registration = this.registrations.get(tab)
    if (!registration) return

    registration.itemEl.remove()
    this.registrations.delete(tab)
    this.updateGroups()

    if (this.activeTab !== tab) return

    tab.containerEl.remove()
    tab.hide()
    this.activeTab = undefined

    const fallback = this.tabs(registration.group)[0] ?? this.tabs()[0]
    if (fallback) {
      this.open(fallback)
    }
    else {
      this.headerEl.hidden = true
    }
  }

  has(tab: T) {
    return this.registrations.has(tab)
  }

  groupOf(tab: T): SettingsGroupId | undefined {
    return this.registrations.get(tab)?.group
  }

  /**
   * Registered tabs in navigation order, optionally limited to one group.
   */
  tabs(group?: SettingsGroupId): T[] {
    const groups = group ? [group] : SETTINGS_GROUPS
    const byItem = new Map<Element, T>()
    this.registrations.forEach(r => byItem.set(r.itemEl, r.tab))

    return groups.flatMap(g =>
      Array.from(this.groupEls[g].itemsEl.children)
        .map(el => byItem.get(el))
        .filter((t): t is T => !!t))
  }

  open(tab: T) {
    const registration = this.registrations.get(tab)
    if (!registration) return

    const isSwitching = this.activeTab !== tab

    this.registrations.forEach(r => {
      const isActive = r.tab === tab
      r.itemEl.classList.toggle('active', isActive)
      if (isActive) r.itemEl.setAttribute('aria-current', 'page')
      else r.itemEl.removeAttribute('aria-current')
    })

    this.activeTab?.containerEl?.remove()
    this.activeTab?.hide()

    this.activeTab = tab

    this.categoryEl.textContent = this.labels.groups[registration.group]
    this.titleEl.textContent = tab.name
    this.headerEl.hidden = false

    this.mainEl.append(tab.containerEl)
    if (isSwitching) this.mainEl.scrollTop = 0
    tab.show()
  }

  /**
   * Show or clear a badge on a tab's navigation item.
   */
  setBadge(tab: T, badge: NavBadge | null) {
    const registration = this.registrations.get(tab)
    if (!registration) return

    const { badgeEl } = registration
    badgeEl.replaceChildren()
    badgeEl.hidden = !badge
    if (!badge) return

    const textEl = document.createElement('span')
    textEl.setAttribute('aria-hidden', 'true')
    textEl.textContent = badge.text

    const srEl = document.createElement('span')
    srEl.className = 'typ-sr-only'
    srEl.textContent = badge.label

    badgeEl.append(textEl, smallIcon('update'), srEl)
  }

  private updateGroups() {
    const counts = {} as Record<SettingsGroupId, number>
    SETTINGS_GROUPS.forEach(g => counts[g] = 0)
    this.registrations.forEach(r => counts[r.group]++)

    for (const group of SETTINGS_GROUPS) {
      const { el, countEl } = this.groupEls[group]
      el.hidden = counts[group] === 0

      if (group === 'community') {
        const count = counts[group]
        countEl.hidden = count === 0
        countEl.textContent = String(count)
        countEl.title = this.labels.communityCount(count)
        countEl.setAttribute('aria-label', this.labels.communityCount(count))
      }
    }
  }

  private findTab(target: EventTarget | null) {
    const itemEl = (target as Element | null)?.closest?.('.typ-nav__item')
    if (!itemEl || !this.navEl.contains(itemEl)) return
    for (const r of this.registrations.values()) {
      if (r.itemEl === itemEl) return r.tab
    }
  }

  private onNavClick = (event: MouseEvent) => {
    const tab = this.findTab(event.target)
    if (tab) this.open(tab)
  }

  private onNavKeydown = (event: KeyboardEvent) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(event.key)) return

    const items = this.tabs().map(t => this.registrations.get(t)!.itemEl)
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    if (current < 0) return

    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? Math.min(current + 1, items.length - 1)
          : Math.max(current - 1, 0)

    event.preventDefault()
    items[next].focus()
  }
}
