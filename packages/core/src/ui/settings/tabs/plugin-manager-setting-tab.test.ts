import 'src/setup-test-env'
import { describe, it, expect, jest, afterEach } from '@jest/globals'
import { registerService } from 'src/common/service'
import { Notice } from 'src/ui/components/notice'
import fs from 'src/io/fs/filesystem'
import { format } from 'src/utils'
import { PluginCatalogState } from '../plugin-catalog-state'
import { PluginManagerSettingTab } from './plugin-manager-setting-tab'

declare function reqnode(id: string): any

const nodeFs = reqnode('fs')
const nodePath = reqnode('path')
const en = JSON.parse(nodeFs.readFileSync(nodePath.join(process.cwd(), 'src/locales/lang.en.json'), 'utf8'))
const t = en.settingTabs.plugins
const pc = en.settingTabs.pluginCommon


function fakeI18n() {
  return { locale: 'en', t: en } as any
}

function fakeConfig() {
  return { on: jest.fn() } as any
}

const appFake = { openFileWithDefaultApp: jest.fn(async () => undefined) }
registerService('app', (() => appFake) as any)
registerService('i18n', (() => fakeI18n()) as any)
registerService('plugin-marketplace', (() => ({ getPluginReadme: jest.fn(async () => undefined) })) as any)
registerService('github', (() => ({ rawUrl: 'https://raw.githubusercontent.com/', baseUrl: 'https://github.com/' })) as any)
registerService('markdown-renderer', (() => ({ renderTo: jest.fn() })) as any)
// `Notice`'s module-level container waits for `command-manager` via a polling
// `until()`; without it registered, the poll throws as an unhandled rejection
// on a real timer in the background of later tests.
registerService('command-manager', (() => ({ register: jest.fn(() => jest.fn()) })) as any)

const stat = () => ({ downloads: 10, updated: 1700000000000, size: 1024 })

let manifestCount = 0
function manifest(overrides: Partial<Record<string, any>> = {}) {
  const id = overrides.id ?? `plugin-${++manifestCount}`
  return {
    id,
    name: id,
    description: '',
    author: '',
    authorUrl: '',
    repo: '',
    version: '1.0.0',
    minAppVersion: '1.0.0',
    minCoreVersion: '1.0.0',
    platforms: ['win32', 'darwin', 'linux'],
    position: 'global',
    dir: `/plugins/${id}`,
    ...overrides,
  }
}

function fakePluginManager(manifests: Record<string, any> = {}, options: { list?: any[], stats?: Record<string, any>, fail?: boolean } = {}) {
  const marketplace = {
    pluginList: [] as any[],
    pluginStats: {} as Record<string, any>,
    get isLoaded() { return !!this.pluginList.length },
    getPlugin(id: string) { return this.pluginList.find((p: any) => p.id === id) },
    loadCommunityPlugins: jest.fn(async () => {
      if (options.fail) throw new Error('network')
      marketplace.pluginList = options.list ?? []
      marketplace.pluginStats = options.stats ?? {}
    }),
  }
  const enabledPlugins: Record<string, boolean> = {}
  return {
    marketplace,
    manifests,
    enabledPlugins,
    enablePlugin: jest.fn(async (id: string) => { enabledPlugins[id] = true }),
    disablePlugin: jest.fn((id: string) => { delete enabledPlugins[id] }),
    updatePlugin: jest.fn(async () => { }),
    uninstallPlugin: jest.fn(async () => { }),
  }
}

function setup(options: { manifests?: Record<string, any>, list?: any[], stats?: Record<string, any>, fail?: boolean } = {}) {
  const plugins = fakePluginManager(options.manifests ?? {}, options)
  const catalog = new PluginCatalogState(plugins as any)
  const context = { catalog, showInstalled: jest.fn(), showMarketplace: jest.fn() }
  const tab = new PluginManagerSettingTab(context as any, fakeConfig(), fakeI18n(), plugins as any)
  return { tab, plugins, catalog, context }
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: any) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0))

const names = (tab: PluginManagerSettingTab) =>
  Array.from(tab.containerEl.querySelectorAll('.typ-plugin-row__name')).map(el => el.textContent)

function rowFor(tab: PluginManagerSettingTab, name: string): HTMLElement | null {
  return Array.from(tab.containerEl.querySelectorAll<HTMLElement>('.typ-plugin-row'))
    .find(el => el.querySelector('.typ-plugin-row__name')?.textContent === name) ?? null
}

const updatesText = (tab: PluginManagerSettingTab) =>
  tab.containerEl.querySelector('.typ-plugin-summary__updates')!.textContent

function buttonWithText(root: ParentNode, text: string): HTMLButtonElement {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find(b => b.textContent?.trim() === text)!
}


describe('Installed Plugins', () => {

  afterEach(() => {
    jest.clearAllMocks()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  describe('installed list', () => {
    it('shows an empty state when no plugins are installed', () => {
      const { tab } = setup()
      tab.onshow()
      expect(tab.containerEl.querySelector('.typ-plugin-row')).toBeNull()
      expect(tab.containerEl.querySelector('.typ-settings-empty')!.textContent).toBe(t.emptyInstalled)
    })

    it('shows a different empty state when nothing matches the filter', () => {
      const { tab } = setup({ manifests: { a: manifest({ id: 'a', name: 'Alpha' }) } })
      tab.onshow()
      tab.setSearchQuery('nomatch')
      expect(tab.containerEl.querySelector('.typ-settings-empty')!.textContent).toBe(t.emptyFiltered)
    })

    it('lists many installed plugins sorted by name; a Local pill appears only once the catalog is ready', async () => {
      const m = {
        b: manifest({ id: 'b', name: 'Bravo' }),
        a: manifest({ id: 'a', name: 'Alpha' }),
        z: manifest({ id: 'z', name: 'Zulu' }), // not in the catalog list
      }
      const { tab, catalog } = setup({
        manifests: m,
        list: [
          { id: 'a', name: 'Alpha', description: '', author: 'A', repo: 'a/a', platforms: ['win32'] },
          { id: 'b', name: 'Bravo', description: '', author: 'B', repo: 'b/b', platforms: ['win32'] },
        ],
        stats: {},
      })
      tab.onshow()
      expect(names(tab)).toEqual(['Alpha', 'Bravo', 'Zulu'])
      expect(tab.containerEl.querySelectorAll('.typ-pill--local')).toHaveLength(0)

      await catalog.load()
      expect(rowFor(tab, 'Zulu')!.querySelector('.typ-pill--local')).not.toBeNull()
      expect(rowFor(tab, 'Alpha')!.querySelector('.typ-pill--local')).toBeNull()
    })

    it('shows Enabled/Disabled pills, and an Update pill + button only when the catalog reports one', async () => {
      const m = { a: manifest({ id: 'a', name: 'Alpha', version: '1.0.0' }), b: manifest({ id: 'b', name: 'Beta', version: '1.0.0' }) }
      const { tab, plugins, catalog } = setup({
        manifests: m,
        list: [
          { id: 'a', name: 'Alpha', description: '', author: 'A', repo: 'a/a', platforms: ['win32'], newestVersion: '1.1.0' },
          { id: 'b', name: 'Beta', description: '', author: 'B', repo: 'b/b', platforms: ['win32'] },
        ],
        stats: { a: stat(), b: stat() },
      })
      plugins.enabledPlugins.a = true
      await catalog.load()
      tab.onshow()

      const rowA = rowFor(tab, 'Alpha')!
      const rowB = rowFor(tab, 'Beta')!
      expect(rowA.querySelector('.typ-pill--enabled')!.textContent).toBe(pc.enabled)
      expect(rowB.querySelector('.typ-pill--disabled')!.textContent).toBe(pc.disabled)
      expect(rowA.querySelector('.typ-pill--update')).not.toBeNull()
      expect(rowB.querySelector('.typ-pill--update')).toBeNull()
      expect(rowA.querySelector('.typ-settings-button--primary')!.textContent).toContain('1.1.0')
      expect(rowB.querySelector('.typ-settings-button--primary')).toBeNull()
    })
  })

  describe('summary: pending updates', () => {
    it('never shows a numeric zero while idle or loading', () => {
      const { tab, catalog } = setup({ manifests: { a: manifest() } })
      tab.onshow()
      expect(catalog.status).toBe('idle')
      expect(updatesText(tab)).toBe(t.updatesChecking)

      catalog.load()
      expect(catalog.status).toBe('loading')
      expect(updatesText(tab)).toBe(t.updatesChecking)
    })

    it('shows "updates unknown" with a Retry button after a failed load', async () => {
      const { tab, catalog } = setup({ manifests: { a: manifest() }, list: [], stats: {} })
      tab.onshow()
      await catalog.load()
      expect(catalog.status).toBe('error')
      expect(updatesText(tab)).toBe(t.updatesUnknown)
      expect(() => buttonWithText(tab.containerEl, t.retry)).not.toThrow()
      expect(buttonWithText(tab.containerEl, t.retry)).toBeDefined()
    })

    it('shows "updates unknown" when ready but without release statistics', async () => {
      const { tab, catalog } = setup({
        manifests: { a: manifest() },
        list: [{ id: 'a', name: 'A', description: '', author: 'A', repo: 'a/a', platforms: ['win32'] }],
        stats: {},
      })
      tab.onshow()
      await catalog.load()
      expect(catalog.status).toBe('ready')
      expect(updatesText(tab)).toBe(t.updatesUnknown)
    })

    it('shows a real zero once statistics confirm there are no pending updates', async () => {
      const { tab, catalog } = setup({
        manifests: { a: manifest({ version: '2.0.0' }) },
        list: [{ id: 'a', name: 'A', description: '', author: 'A', repo: 'a/a', platforms: ['win32'] }],
        stats: { a: stat() },
      })
      tab.onshow()
      await catalog.load()
      expect(updatesText(tab)).toBe(format(t.updatesAvailable, [0]))
    })

    it('Retry calls catalog.load(true)', async () => {
      const { tab, catalog } = setup({ manifests: { a: manifest() }, list: [], stats: {} })
      tab.onshow()
      await catalog.load()
      const loadSpy = jest.spyOn(catalog, 'load')
      buttonWithText(tab.containerEl, t.retry).click()
      expect(loadSpy).toHaveBeenCalledWith(true)
    })

    it('Browse marketplace calls context.showMarketplace', () => {
      const { tab, context } = setup()
      tab.onshow()
      buttonWithText(tab.containerEl, t.browseMarketplace).click()
      expect(context.showMarketplace).toHaveBeenCalledTimes(1)
    })
  })

  describe('search and filters', () => {
    function twoPlugins() {
      return {
        a: manifest({ id: 'a', name: 'Alpha', description: 'first plugin', author: 'Carol', position: 'global' }),
        b: manifest({ id: 'b', name: 'Beta', description: 'second plugin', author: 'Dave', position: 'vault' }),
      }
    }

    it('search matches name, description and author case-insensitively, after the debounce', () => {
      jest.useFakeTimers()
      const { tab } = setup({ manifests: twoPlugins() })
      tab.onshow()
      const input = tab.containerEl.querySelector<HTMLInputElement>('.typ-settings-input')!
      input.value = 'DAVE'
      input.dispatchEvent(new Event('input'))
      // not yet applied before the debounce elapses
      expect(rowFor(tab, 'Alpha')).not.toBeNull()

      jest.advanceTimersByTime(400)
      expect(rowFor(tab, 'Alpha')).toBeNull()
      expect(rowFor(tab, 'Beta')).not.toBeNull()
    })

    it('setSearchQuery sets the input value and filters immediately, without a debounce', () => {
      const { tab } = setup({ manifests: twoPlugins() })
      tab.onshow()
      tab.setSearchQuery('alp')
      expect(tab.containerEl.querySelector<HTMLInputElement>('.typ-settings-input')!.value).toBe('alp')
      expect(rowFor(tab, 'Alpha')).not.toBeNull()
      expect(rowFor(tab, 'Beta')).toBeNull()
    })

    it('the Show select filters by enabled, disabled, updates available, global and this folder', async () => {
      const m = twoPlugins()
      const { tab, plugins, catalog } = setup({
        manifests: m,
        list: [{ id: 'a', name: 'Alpha', description: '', author: 'Carol', repo: 'carol/a', platforms: ['win32'], newestVersion: '9.9.9' }],
        stats: { a: stat() },
      })
      plugins.enabledPlugins.a = true
      await catalog.load()
      tab.onshow()

      const select = tab.containerEl.querySelector<HTMLSelectElement>('.typ-settings-select')!
      const setFilter = (value: string) => { select.value = value; select.dispatchEvent(new Event('change')) }

      setFilter('enabled')
      expect(rowFor(tab, 'Alpha')).not.toBeNull()
      expect(rowFor(tab, 'Beta')).toBeNull()

      setFilter('disabled')
      expect(rowFor(tab, 'Alpha')).toBeNull()
      expect(rowFor(tab, 'Beta')).not.toBeNull()

      setFilter('updates')
      expect(rowFor(tab, 'Alpha')).not.toBeNull()
      expect(rowFor(tab, 'Beta')).toBeNull()

      setFilter('global')
      expect(rowFor(tab, 'Alpha')).not.toBeNull()
      expect(rowFor(tab, 'Beta')).toBeNull()

      setFilter('folder')
      expect(rowFor(tab, 'Alpha')).toBeNull()
      expect(rowFor(tab, 'Beta')).not.toBeNull()
    })
  })

  describe('row actions', () => {
    it('toggling calls enable/disable and updates the row in place, keeping focus', async () => {
      const { tab, plugins } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      tab.onshow()
      document.body.append(tab.containerEl)

      const row = rowFor(tab, 'Plugin A')!
      const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]')!
      expect(checkbox.checked).toBe(false)
      checkbox.focus()
      checkbox.click()
      await flushPromises()

      expect(plugins.enablePlugin).toHaveBeenCalledWith('a')
      expect(rowFor(tab, 'Plugin A')).toBe(row)
      expect(document.activeElement).toBe(checkbox)
      expect(row.querySelector('.typ-pill--enabled')!.textContent).toBe(pc.enabled)

      checkbox.click()
      await flushPromises()
      expect(plugins.disablePlugin).toHaveBeenCalledWith('a')
      expect(row.querySelector('.typ-pill--disabled')!.textContent).toBe(pc.disabled)
      tab.containerEl.remove()
    })

    it('re-syncs the toggle when enabling is refused', async () => {
      const { tab, plugins } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      plugins.enablePlugin.mockImplementation(async () => { /* refused, e.g. needs a newer core */ })
      tab.onshow()

      const row = rowFor(tab, 'Plugin A')!
      const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]')!
      checkbox.click()
      await flushPromises()

      expect(checkbox.checked).toBe(false)
      expect(row.querySelector('.typ-pill--disabled')).not.toBeNull()
    })

    it('uninstall guards repeat clicks, keeps the row until settled, and reports a failure', async () => {
      const { tab, plugins } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      const errorSpy = jest.spyOn(Notice, 'error').mockImplementation(() => undefined as any)
      const deferred = createDeferred<void>()
      plugins.uninstallPlugin.mockImplementation((id: string) => {
        delete plugins.manifests[id] // mirrors PluginManager.uninstallPlugin's synchronous delete
        return deferred.promise
      })
      tab.onshow()

      const button = rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!
      button.click()
      button.click()
      expect(plugins.uninstallPlugin).toHaveBeenCalledTimes(1)

      const pendingRow = rowFor(tab, 'Plugin A')
      expect(pendingRow).not.toBeNull()
      expect(pendingRow!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.disabled).toBe(true)
      expect(pendingRow!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!.disabled).toBe(true)

      deferred.reject(new Error('locked'))
      await deferred.promise.catch(() => { })

      expect(errorSpy).toHaveBeenCalledWith('locked')
      // The manager already dropped the manifest, so the page shows the manager's
      // state instead of a row whose controls no longer work.
      expect(rowFor(tab, 'Plugin A')).toBeNull()
    })

    it('keeps the row usable when a failed uninstall left the manifest in place', async () => {
      const { tab, plugins } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      jest.spyOn(Notice, 'error').mockImplementation(() => undefined as any)
      plugins.uninstallPlugin.mockImplementation(async () => { throw new Error('denied') })
      tab.onshow()

      rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!.click()
      await flushPromises()

      const rowAfter = rowFor(tab, 'Plugin A')
      expect(rowAfter).not.toBeNull()
      expect(rowAfter!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.disabled).toBe(false)
    })

    it('ignores repeat toggle clicks while enabling is in flight', async () => {
      const { tab, plugins } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      const deferred = createDeferred<void>()
      plugins.enablePlugin.mockImplementation(() => deferred.promise)
      tab.onshow()

      const checkbox = rowFor(tab, 'Plugin A')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
      checkbox.click()
      expect(checkbox.checked).toBe(true)
      expect(checkbox.getAttribute('aria-busy')).toBe('true')
      checkbox.click()
      checkbox.click()
      expect(plugins.enablePlugin).toHaveBeenCalledTimes(1)
      expect(plugins.disablePlugin).not.toHaveBeenCalled()

      plugins.enabledPlugins.a = true
      deferred.resolve()
      await flushPromises()
      expect(checkbox.hasAttribute('aria-busy')).toBe(false)
      expect(checkbox.checked).toBe(true)
    })

    it('keeps other rows and moves focus to a neighbour when a focused row is uninstalled', async () => {
      const { tab, plugins } = setup({
        manifests: {
          a: manifest({ id: 'a', name: 'Plugin A' }),
          b: manifest({ id: 'b', name: 'Plugin B' }),
          c: manifest({ id: 'c', name: 'Plugin C' }),
        },
      })
      plugins.uninstallPlugin.mockImplementation((id: string) => {
        delete plugins.manifests[id]
        return Promise.resolve()
      })
      tab.onshow()
      document.body.append(tab.containerEl)

      const rowA = rowFor(tab, 'Plugin A')!
      const rowC = rowFor(tab, 'Plugin C')!
      const uninstallB = rowFor(tab, 'Plugin B')!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!
      uninstallB.focus()
      uninstallB.click()
      await flushPromises()

      expect(rowFor(tab, 'Plugin B')).toBeNull()
      expect(rowFor(tab, 'Plugin A')).toBe(rowA)
      expect(rowFor(tab, 'Plugin C')).toBe(rowC)
      expect(document.activeElement).not.toBe(document.body)
      expect(rowC.contains(document.activeElement)).toBe(true)
      tab.containerEl.remove()
    })

    it('uninstall removes the row and notifies the catalog on success', async () => {
      const { tab, plugins, catalog } = setup({ manifests: { a: manifest({ id: 'a', name: 'Plugin A' }) } })
      const notifySpy = jest.spyOn(catalog, 'notify')
      plugins.uninstallPlugin.mockImplementation((id: string) => {
        delete plugins.manifests[id]
        return Promise.resolve()
      })
      tab.onshow()
      rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!.click()
      await flushPromises()

      expect(notifySpy).toHaveBeenCalled()
      expect(rowFor(tab, 'Plugin A')).toBeNull()
    })

    it('update guards repeat clicks and names the plugin when the update fails', async () => {
      const { tab, plugins, catalog } = setup({
        manifests: { a: manifest({ id: 'a', name: 'Plugin A', version: '1.0.0' }) },
        list: [{ id: 'a', name: 'Plugin A', description: '', author: 'A', repo: 'a/a', platforms: ['win32'], newestVersion: '1.1.0' }],
        stats: { a: stat() },
      })
      await catalog.load()
      const errorSpy = jest.spyOn(Notice, 'error').mockImplementation(() => undefined as any)
      const deferred = createDeferred<void>()
      plugins.updatePlugin.mockImplementation(() => deferred.promise)
      tab.onshow()

      // Each click's `performAction()` re-renders the row synchronously (to show the
      // pending state), so the button must be re-queried between clicks.
      rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!.click()
      const pendingButton = rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!
      expect(pendingButton.disabled).toBe(true)
      pendingButton.click()
      expect(plugins.updatePlugin).toHaveBeenCalledTimes(1)

      deferred.reject(new Error('network'))
      await deferred.promise.catch(() => { })

      // An update can fail before its install step without any notice of its own,
      // so the page always reports which plugin failed, once.
      expect(errorSpy).toHaveBeenCalledTimes(1)
      expect(errorSpy).toHaveBeenCalledWith(t.updateFailed.replace('{0}', 'Plugin A').replace('{1}', 'network'))
      const buttonAfter = rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!
      expect(buttonAfter.disabled).toBe(false)
    })

    it('calls catalog.notify() after a successful update', async () => {
      const { tab, plugins, catalog } = setup({
        manifests: { a: manifest({ id: 'a', name: 'Plugin A', version: '1.0.0' }) },
        list: [{ id: 'a', name: 'Plugin A', description: '', author: 'A', repo: 'a/a', platforms: ['win32'], newestVersion: '1.1.0' }],
        stats: { a: stat() },
      })
      await catalog.load()
      const notifySpy = jest.spyOn(catalog, 'notify')
      plugins.updatePlugin.mockResolvedValue(undefined)
      tab.onshow()

      rowFor(tab, 'Plugin A')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!.click()
      await flushPromises()
      expect(notifySpy).toHaveBeenCalled()
    })
  })

  describe('row structure and safety', () => {
    it('keeps heading, actions, meta, links and description as separate elements, in that DOM order', async () => {
      const evil = '<img src=x onerror=alert(1)>'
      const m = { a: manifest({ id: 'a', name: evil, description: evil, author: evil, repo: 'a/a' }) }
      const { tab, catalog } = setup({
        manifests: m,
        list: [{ id: 'a', name: evil, description: 'catalog desc', author: evil, repo: 'a/a', platforms: ['win32'] }],
        stats: { a: { downloads: 5, updated: 1700000000000, size: 2048 } },
      })
      await catalog.load()
      tab.onshow()

      const row = tab.containerEl.querySelector('.typ-plugin-row')!
      const sections = Array.from(row.children).map(c => c.className)
      expect(sections).toEqual([
        'typ-plugin-row__heading',
        'typ-plugin-row__actions',
        'typ-plugin-row__meta',
        'typ-plugin-row__links',
        'typ-plugin-row__description',
        'typ-plugin-row__details',
      ])
      expect(row.querySelector('.typ-plugin-row__meta')).not.toBe(row.querySelector('.typ-plugin-row__links'))
    })

    it('never renders untrusted manifest fields as markup', async () => {
      const evil = '<img src=x onerror=alert(1)>'
      const { tab } = setup({ manifests: { a: manifest({ id: 'a', name: evil, description: evil, author: evil }) } })
      tab.onshow()

      const row = rowFor(tab, evil)!
      expect(row.querySelector('img')).toBeNull()
      expect(row.querySelector('.typ-plugin-row__name')!.textContent).toBe(evil)
      const nameEl = row.querySelector('.typ-plugin-row__name')!
      expect(nameEl.innerHTML).not.toContain('<img')
    })
  })

  describe('folder link', () => {
    it('opens the plugin folder through the app service when the directory exists', async () => {
      jest.spyOn(fs, 'access').mockResolvedValue(undefined as any)
      const { tab } = setup({ manifests: { a: manifest({ id: 'a', name: 'Alpha', dir: '/plugins/a' }) } })
      tab.onshow()

      buttonWithText(rowFor(tab, 'Alpha')!, pc.openFolder).click()
      await flushPromises()
      expect(appFake.openFileWithDefaultApp).toHaveBeenCalledWith('/plugins/a')
    })

    it('shows an error notice when the plugin directory is missing', async () => {
      const errorSpy = jest.spyOn(Notice, 'error').mockImplementation(() => undefined as any)
      const { tab } = setup({ manifests: { a: manifest({ id: 'a', name: 'Alpha', dir: undefined }) } })
      tab.onshow()

      buttonWithText(rowFor(tab, 'Alpha')!, pc.openFolder).click()
      await flushPromises()
      expect(errorSpy).toHaveBeenCalledWith(pc.folderMissing)
      expect(appFake.openFileWithDefaultApp).not.toHaveBeenCalled()
    })
  })
})
