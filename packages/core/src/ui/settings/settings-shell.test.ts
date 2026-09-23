import 'src/setup-test-env'
import { describe, it, expect, jest, beforeEach } from '@jest/globals'
import { SettingsShell, STANDARD_TAB_CLASS, type ShellTab } from './settings-shell'


const labels = {
  nav: 'Settings pages',
  groups: {
    'core': 'Core',
    'plugins': 'Plugins',
    'core-plugins': 'Core Plugins',
    'community': 'Community Plugins',
  },
  communityCount: (n: number) => `Community plugin settings pages: ${n}`,
}

function fakeTab(name: string): ShellTab & { show: jest.Mock, hide: jest.Mock } {
  const containerEl = document.createElement('div')
  containerEl.className = 'typ-setting-tab'
  containerEl.textContent = `content of ${name}`
  return { name, containerEl, show: jest.fn(), hide: jest.fn() }
}

function setup() {
  const shell = new SettingsShell(labels)
  document.body.replaceChildren(shell.navEl, shell.mainEl)
  return shell
}

const groupTitles = (shell: SettingsShell) =>
  Array.from(shell.navEl.querySelectorAll<HTMLElement>('.typ-nav__group'))
    .filter(el => !el.hidden)
    .map(el => el.querySelector('.typ-nav__group-label')!.textContent)

const itemLabels = (shell: SettingsShell, group: string) =>
  Array.from(shell.navEl.querySelectorAll(`[data-group="${group}"] .typ-nav__item .typ-nav__label`))
    .map(el => el.textContent)

const itemOf = (shell: SettingsShell, tab: ShellTab) =>
  Array.from(shell.navEl.querySelectorAll<HTMLButtonElement>('.typ-nav__item'))
    .find(el => el.dataset.name === tab.name)!


describe('SettingsShell', () => {

  let shell: SettingsShell

  beforeEach(() => {
    shell = setup()
  })

  function addBuiltins() {
    const tabs = {
      fileLink: fakeTab('File & Link'),
      appearance: fakeTab('Appearance'),
      hotkey: fakeTab('Hotkey'),
      about: fakeTab('About'),
      marketplace: fakeTab('Plugin Marketplace'),
      installed: fakeTab('Installed Plugins'),
      corePlugins: fakeTab('Core Plugins'),
    }
    shell.add(tabs.fileLink, 'core', { icon: 'file-link', standard: true })
    shell.add(tabs.appearance, 'core', { icon: 'appearance', standard: true })
    shell.add(tabs.hotkey, 'core', { icon: 'hotkey', standard: true })
    shell.add(tabs.about, 'core', { icon: 'about', standard: true })
    shell.add(tabs.marketplace, 'plugins', { icon: 'marketplace', standard: true })
    shell.add(tabs.installed, 'plugins', { icon: 'installed', standard: true })
    shell.add(tabs.corePlugins, 'core-plugins', { icon: 'core-plugins', standard: true })
    return tabs
  }

  describe('navigation groups', () => {
    it('renders the groups in order and hides the empty community group', () => {
      addBuiltins()
      expect(groupTitles(shell)).toEqual(['Core', 'Plugins', 'Core Plugins'])
      expect(itemLabels(shell, 'core')).toEqual(['File & Link', 'Appearance', 'Hotkey', 'About'])
      expect(itemLabels(shell, 'plugins')).toEqual(['Plugin Marketplace', 'Installed Plugins'])
    })

    it('exposes a labelled navigation landmark of buttons with icons', () => {
      addBuiltins()
      expect(shell.navEl.tagName).toBe('NAV')
      expect(shell.navEl.getAttribute('aria-label')).toBe('Settings pages')
      const items = shell.navEl.querySelectorAll('.typ-nav__item')
      items.forEach(item => {
        expect(item.tagName).toBe('BUTTON')
        expect(item.getAttribute('type')).toBe('button')
        expect(item.querySelector('.typ-nav__icon svg')).not.toBeNull()
        expect(item.querySelector('.typ-nav__icon')!.getAttribute('aria-hidden')).toBe('true')
      })
    })

    it('shows community pages with a count of settings pages', () => {
      addBuiltins()
      shell.add(fakeTab('Plugin A'), 'community')
      shell.add(fakeTab('Plugin B'), 'community')

      expect(groupTitles(shell)).toEqual(['Core', 'Plugins', 'Core Plugins', 'Community Plugins'])
      const countEl = shell.navEl.querySelector<HTMLElement>('[data-group="community"] .typ-nav__group-count')!
      expect(countEl.hidden).toBe(false)
      expect(countEl.textContent).toBe('2')
      expect(countEl.getAttribute('aria-label')).toBe('Community plugin settings pages: 2')
    })

    it('adds core plugin pages after the core plugin manager', () => {
      addBuiltins()
      shell.add(fakeTab('Workspace'), 'core-plugins', { icon: 'workspace', standard: true })
      expect(itemLabels(shell, 'core-plugins')).toEqual(['Core Plugins', 'Workspace'])
    })

    it('does not register the same tab twice', () => {
      const tab = fakeTab('A')
      shell.add(tab, 'community')
      shell.add(tab, 'community')
      expect(shell.tabs()).toEqual([tab])
    })
  })

  describe('standard layout class', () => {
    it('is applied only to tabs registered as standard', () => {
      const core = fakeTab('Core page')
      const community = fakeTab('Community page')
      shell.add(core, 'core', { standard: true })
      shell.add(community, 'community')
      expect(core.containerEl.classList.contains(STANDARD_TAB_CLASS)).toBe(true)
      expect(community.containerEl.classList.contains(STANDARD_TAB_CLASS)).toBe(false)
    })
  })

  describe('open()', () => {
    it('renders the category above a single page title', () => {
      const { hotkey } = addBuiltins()
      shell.open(hotkey)

      const header = shell.mainEl.querySelector('.typ-settings-page-header')!
      expect(header.querySelector('.typ-settings-page-header__category')!.textContent).toBe('Core')
      expect(header.querySelector('h1')!.textContent).toBe('Hotkey')
      expect(shell.mainEl.querySelectorAll('h1')).toHaveLength(1)
      expect(header.children).toHaveLength(2)
      // Typora's stylesheet positions every `<header>` element for its title
      // bar, which pulled the page header out of the modal in the native app.
      expect(header.tagName).toBe('DIV')
      expect(shell.mainEl.querySelector('header')).toBeNull()
    })

    it('uses the group of the tab as category', () => {
      addBuiltins()
      const community = fakeTab('My Plugin')
      shell.add(community, 'community')
      shell.open(community)
      expect(shell.mainEl.querySelector('.typ-settings-page-header__category')!.textContent).toBe('Community Plugins')
      expect(shell.mainEl.querySelector('h1')!.textContent).toBe('My Plugin')
    })

    it('swaps tab content and calls hide/show', () => {
      const { fileLink, appearance } = addBuiltins()
      shell.open(fileLink)
      expect(fileLink.show).toHaveBeenCalledTimes(1)
      expect(shell.mainEl.contains(fileLink.containerEl)).toBe(true)

      shell.open(appearance)
      expect(fileLink.hide).toHaveBeenCalledTimes(1)
      expect(appearance.show).toHaveBeenCalledTimes(1)
      expect(shell.mainEl.contains(fileLink.containerEl)).toBe(false)
      expect(shell.mainEl.contains(appearance.containerEl)).toBe(true)
      expect(shell.activeTab).toBe(appearance)
    })

    it('marks exactly one item as current', () => {
      const { fileLink, about } = addBuiltins()
      shell.open(fileLink)
      shell.open(about)
      const current = shell.navEl.querySelectorAll('[aria-current="page"]')
      expect(current).toHaveLength(1)
      expect(current[0]).toBe(itemOf(shell, about))
      expect(itemOf(shell, about).classList.contains('active')).toBe(true)
      expect(itemOf(shell, fileLink).classList.contains('active')).toBe(false)
    })

    it('re-opening the active tab re-runs hide/show (config switch refresh)', () => {
      const { fileLink } = addBuiltins()
      shell.open(fileLink)
      shell.open(fileLink)
      expect(fileLink.hide).toHaveBeenCalledTimes(1)
      expect(fileLink.show).toHaveBeenCalledTimes(2)
      expect(shell.mainEl.querySelectorAll('.typ-setting-tab')).toHaveLength(1)
    })

    it('ignores unregistered tabs', () => {
      const { fileLink } = addBuiltins()
      shell.open(fileLink)
      shell.open(fakeTab('stranger'))
      expect(shell.activeTab).toBe(fileLink)
    })
  })

  describe('navigation clicks', () => {
    it('opens a tab when clicking nested icon or label elements', () => {
      const { appearance, about } = addBuiltins()

      itemOf(shell, appearance).querySelector('.typ-nav__label')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(shell.activeTab).toBe(appearance)

      itemOf(shell, about).querySelector('svg')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(shell.activeTab).toBe(about)
    })

    it('distinguishes tabs with duplicate visible names', () => {
      addBuiltins()
      const first = fakeTab('Same Name')
      const second = fakeTab('Same Name')
      shell.add(first, 'community')
      shell.add(second, 'community')

      const items = shell.navEl.querySelectorAll<HTMLButtonElement>('[data-group="community"] .typ-nav__item')
      items[1].click()
      expect(shell.activeTab).toBe(second)
      items[0].click()
      expect(shell.activeTab).toBe(first)
    })

    it('handles names containing quotes and markup as text', () => {
      const tab = fakeTab(`Quote "x" <b>bold</b>`)
      shell.add(tab, 'community')
      const item = shell.navEl.querySelector<HTMLButtonElement>('.typ-nav__item')!
      expect(item.querySelector('b')).toBeNull()
      expect(item.querySelector('.typ-nav__label')!.textContent).toBe(`Quote "x" <b>bold</b>`)
      item.click()
      expect(shell.activeTab).toBe(tab)
    })

    it('moves focus with arrow keys', () => {
      const { fileLink, appearance } = addBuiltins()
      itemOf(shell, fileLink).focus()
      shell.navEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(document.activeElement).toBe(itemOf(shell, appearance))
      shell.navEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
      expect(document.activeElement).toBe(itemOf(shell, fileLink))
    })
  })

  describe('remove()', () => {
    it('removes the navigation item and updates the community count', () => {
      addBuiltins()
      const a = fakeTab('Plugin A')
      const b = fakeTab('Plugin B')
      shell.add(a, 'community')
      const dispose = shell.add(b, 'community')

      dispose()
      expect(itemLabels(shell, 'community')).toEqual(['Plugin A'])
      expect(shell.navEl.querySelector('[data-group="community"] .typ-nav__group-count')!.textContent).toBe('1')

      shell.remove(a)
      expect(groupTitles(shell)).toEqual(['Core', 'Plugins', 'Core Plugins'])
    })

    it('falls back to the first tab of the same group when the active tab is removed', () => {
      const { corePlugins } = addBuiltins()
      const workspace = fakeTab('Workspace')
      shell.add(workspace, 'core-plugins')
      shell.open(workspace)

      shell.remove(workspace)
      expect(workspace.hide).toHaveBeenCalled()
      expect(shell.mainEl.contains(workspace.containerEl)).toBe(false)
      expect(shell.activeTab).toBe(corePlugins)
    })

    it('falls back to the first tab overall when the group becomes empty', () => {
      const { fileLink } = addBuiltins()
      const community = fakeTab('Plugin A')
      shell.add(community, 'community')
      shell.open(community)

      shell.remove(community)
      expect(shell.activeTab).toBe(fileLink)
      expect(shell.mainEl.querySelector('h1')!.textContent).toBe('File & Link')
    })

    it('removing a duplicate-named tab keeps the other one', () => {
      const first = fakeTab('Same')
      const second = fakeTab('Same')
      shell.add(first, 'community')
      shell.add(second, 'community')
      shell.remove(first)
      expect(shell.tabs()).toEqual([second])
    })

    it('is a no-op for unknown tabs', () => {
      addBuiltins()
      expect(() => shell.remove(fakeTab('nope'))).not.toThrow()
    })
  })

  describe('setBadge()', () => {
    it('shows an accessible badge and clears it', () => {
      const { installed } = addBuiltins()
      const badgeEl = itemOf(shell, installed).querySelector<HTMLElement>('.typ-nav__badge')!
      expect(badgeEl.hidden).toBe(true)

      shell.setBadge(installed, { text: '2', label: '2 plugin updates available' })
      expect(badgeEl.hidden).toBe(false)
      expect(badgeEl.querySelector('[aria-hidden="true"]')!.textContent).toBe('2')
      expect(badgeEl.querySelector('.typ-sr-only')!.textContent).toBe('2 plugin updates available')

      shell.setBadge(installed, null)
      expect(badgeEl.hidden).toBe(true)
      expect(badgeEl.textContent).toBe('')
    })
  })
})
