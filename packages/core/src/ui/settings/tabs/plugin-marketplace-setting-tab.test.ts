import 'src/setup-test-env'
import { describe, it, expect, jest, afterEach } from '@jest/globals'
import fs from 'node:fs'
import { registerService } from 'src/common/service'
import { platform } from 'src/common/constants'
import { Notice } from 'src/ui/components/notice'
import { format } from 'src/utils'
import { formatDate, formatFileSize, platformName } from '../plugin-row'
import { PluginMarketplaceSettingTab } from './plugin-marketplace-setting-tab'


const en = JSON.parse(fs.readFileSync(new URL('../../../locales/lang.en.json', import.meta.url), 'utf8'))

const t = en.settingTabs.pluginMarketplace
const pc = en.settingTabs.pluginCommon

const CURRENT = platform()
const OTHER = CURRENT === 'win32' ? 'darwin' : 'win32'

// `Notice` starts a module-level `NoticeContainer` that polls
// `useService('command-manager')`; register a fake so that poll never throws.
registerService('command-manager', () => ({ register: jest.fn(() => jest.fn()) } as any))


function catalogList(): any[] {
  return [
    { id: 'available', name: 'Available Plugin', description: 'An available plugin for testing search', author: 'Alice', repo: 'alice/available', platforms: [CURRENT] },
    { id: 'installed', name: 'Installed Plugin', description: 'Already installed plugin', author: 'Bob', repo: 'bob/installed', platforms: [CURRENT] },
    { id: 'unsupported', name: 'Unsupported Plugin', description: 'Not for this platform', author: 'Carol', repo: 'carol/unsupported', platforms: [OTHER] },
    { id: 'nostats', name: 'No Stats Plugin', description: 'Has no stats entry', author: 'Dave', repo: 'dave/nostats', platforms: [CURRENT] },
    { id: 'xss', name: '<img src=x onerror=alert(1)>', description: 'desc', author: 'Eve', repo: 'eve/xss', platforms: [CURRENT] },
  ]
}

function statsMap(): Record<string, any> {
  return {
    available: { downloads: 1234, updated: Date.UTC(2024, 0, 15), size: 2_500_000 },
    installed: { downloads: 500, updated: Date.UTC(2023, 5, 1), size: 1024 },
    xss: { downloads: 10, updated: Date.UTC(2022, 0, 1), size: 500 },
  }
}

function manifestsMap(): Record<string, any> {
  return {
    installed: { id: 'installed', name: 'Installed Plugin', version: '1.0.0', position: 'global', dir: '/plugins/installed', description: '', author: 'Bob', authorUrl: '', repo: 'bob/installed', minAppVersion: '', minCoreVersion: '', platforms: [CURRENT] },
    'local-only': { id: 'local-only', name: 'Local Only Plugin', version: '0.9.0', position: 'vault', dir: '/plugins/local-only', description: '', author: 'Zed', authorUrl: '', repo: '', minAppVersion: '', minCoreVersion: '', platforms: [CURRENT] },
  }
}

interface SetupOptions {
  isUsingGlobalConfig?: boolean
  fileIsNode?: boolean
  failLoad?: boolean
  emptyLoad?: boolean
}

function setup(options: SetupOptions = {}) {
  jest.spyOn(Notice, 'success').mockImplementation(() => undefined as any)
  jest.spyOn(Notice, 'error').mockImplementation(() => undefined as any)

  const plugins: any = { manifests: manifestsMap(), enabledPlugins: { installed: true } }

  const marketplace: any = {
    // Mirrors the real `PluginMarketplace`: `pluginList` only gets populated by
    // a successful `loadCommunityPlugins()` call, so a failing/empty load must
    // start from an empty list for `isLoaded` to correctly reflect failure.
    pluginList: (options.failLoad || options.emptyLoad) ? [] : catalogList(),
    pluginStats: statsMap(),
    get isLoaded() { return this.pluginList.length > 0 },
    loadCommunityPlugins: jest.fn(async () => {
      if (options.failLoad) throw new Error('network error')
      if (options.emptyLoad) marketplace.pluginList = []
    }),
    installPlugin: jest.fn(async (info: any, pos: 'global' | 'vault') => {
      plugins.manifests[info.id] = {
        id: info.id, name: info.name, version: '1.0.0', position: pos, dir: `/plugins/${info.id}`,
        description: info.description, author: info.author, authorUrl: '', repo: info.repo,
        minAppVersion: '', minCoreVersion: '', platforms: info.platforms,
      }
    }),
    getPluginReadme: jest.fn(async () => undefined),
    clearReadmeCache: jest.fn(),
  }

  const settingsData: Record<string, any> = { downloader: 'Typora', githubProxy: 'github' }
  const changeListeners: Record<string, Array<(key: string, value: any) => void>> = {}
  const settings: any = {
    get: (key: string) => settingsData[key],
    set: jest.fn((key: string, value: any) => {
      settingsData[key] = value
      ;(changeListeners[key] || []).forEach(cb => cb(key, value))
    }),
    onChange: jest.fn((key: string, cb: any) => {
      (changeListeners[key] ??= []).push(cb)
    }),
  }

  const switchListeners: Array<() => void> = []
  const config: any = {
    isUsingGlobalConfig: options.isUsingGlobalConfig ?? true,
    on: jest.fn((event: string, cb: () => void) => { if (event === 'switch') switchListeners.push(cb) }),
    fireSwitch: () => switchListeners.forEach(cb => cb()),
  }

  const github: any = {
    proxies: [{ id: 'github' }, { id: 'ghproxy.net' }],
    rawUrl: 'https://raw.githubusercontent.com/',
    baseUrl: 'https://github.com/',
    getDefaultBranch: jest.fn(async () => 'main'),
    getFileText: jest.fn(async () => undefined),
  }

  const mdRenderer: any = { renderTo: jest.fn() }
  const app: any = { openFileWithDefaultApp: jest.fn(async () => {}), on: jest.fn(), emit: jest.fn() }
  const i18n: any = { locale: 'en', t: en }

  registerService('i18n', () => i18n)
  registerService('plugin-marketplace', () => marketplace)
  registerService('github', () => github)
  registerService('markdown-renderer', () => mdRenderer)
  registerService('app', () => app)

  ;(globalThis as any).File.isNode = options.fileIsNode ?? true

  const context = {
    catalog: { load: jest.fn(async () => {}), notify: jest.fn() } as any,
    showInstalled: jest.fn(),
    showMarketplace: jest.fn(),
  }

  const tab = new PluginMarketplaceSettingTab(context, config, settings, i18n, github, plugins, marketplace, mdRenderer)

  return { tab, marketplace, plugins, settings, config, github, mdRenderer, app, i18n, context }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

const resultsEl = (tab: PluginMarketplaceSettingTab) => tab.containerEl.querySelector('.typ-plugin-marketplace-results')!
const rowsOf = (tab: PluginMarketplaceSettingTab) => Array.from(resultsEl(tab).querySelectorAll<HTMLElement>('.typ-plugin-row'))
const rowIds = (tab: PluginMarketplaceSettingTab) => rowsOf(tab).map(r => r.dataset.id)
const field = (tab: PluginMarketplaceSettingTab, name: string) =>
  tab.containerEl.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${name}"]`)

function selectValue(select: HTMLSelectElement, value: string) {
  select.value = value
  select.dispatchEvent(new Event('change', { bubbles: true }))
}


describe('PluginMarketplaceSettingTab', () => {

  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('loads and renders the catalog on show()', async () => {
    const { tab, marketplace } = setup()
    tab.show()
    await flush()
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
    expect(rowIds(tab).sort()).toEqual(['available', 'installed', 'nostats', 'unsupported', 'xss'].sort())
  })

  it('does not render local-only plugins that are absent from the catalog', async () => {
    const { tab } = setup()
    tab.show()
    await flush()
    ;(tab as any).showFilter = 'all'
    ;(tab as any).renderResults()
    expect(rowIds(tab)).not.toContain('local-only')
  })

  describe('search', () => {
    it('matches by name, description, author, or repo, case-insensitively', async () => {
      const { tab } = setup()
      tab.show()
      await flush()
      const state = tab as any

      state.search = 'alice'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['available'])

      state.search = 'FOR TESTING SEARCH'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['available'])

      state.search = 'bob'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['installed'])

      state.search = 'dave/nostats'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['nostats'])

      state.search = 'zz-nothing-matches-zz'
      state.renderResults()
      expect(rowIds(tab)).toEqual([])
    })

    it('debounces the search input before filtering', async () => {
      const { tab } = setup()
      tab.show()
      await flush()

      jest.useFakeTimers()
      const search = field(tab, 'search') as HTMLInputElement

      search.value = 'alice'
      search.dispatchEvent(new Event('input', { bubbles: true }))
      search.value = 'alicealice'
      search.dispatchEvent(new Event('input', { bubbles: true }))

      // debounce pending: no filtering applied yet
      expect(rowIds(tab).length).toBe(5)

      jest.advanceTimersByTime(400)

      // last typed value ('alicealice') matches nothing
      expect(rowIds(tab)).toEqual([])
    })

    it('never triggers a network request', async () => {
      const { tab, marketplace } = setup()
      tab.show()
      await flush()
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
      ;(tab as any).search = 'alice'
      ;(tab as any).renderResults()
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
    })
  })

  describe('Show filter', () => {
    it('filters by all/available/installed/unsupported', async () => {
      const { tab } = setup()
      tab.show()
      await flush()
      const state = tab as any

      state.showFilter = 'available'
      state.renderResults()
      expect(rowIds(tab).sort()).toEqual(['available', 'nostats', 'xss'].sort())

      state.showFilter = 'installed'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['installed'])

      state.showFilter = 'unsupported'
      state.renderResults()
      expect(rowIds(tab)).toEqual(['unsupported'])

      state.showFilter = 'all'
      state.renderResults()
      expect(rowIds(tab).sort()).toEqual(['available', 'installed', 'nostats', 'unsupported', 'xss'].sort())
    })

    it('never triggers a network request', async () => {
      const { tab, marketplace } = setup()
      tab.show()
      await flush()
      const show = field(tab, 'show') as HTMLSelectElement
      selectValue(show, 'installed')
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
    })
  })

  describe('Sort', () => {
    it('sorts by updated/downloads without mutating pluginList, and catalog order is a no-op', async () => {
      const { tab, marketplace } = setup()
      tab.show()
      await flush()
      const state = tab as any
      const originalOrder = marketplace.pluginList.map((p: any) => p.id)

      state.sort = 'updated'
      state.renderResults()
      // available (2024) > installed (2023) > xss (2022) > unsupported/nostats (no stats, tie, catalog order)
      expect(rowIds(tab)).toEqual(['available', 'installed', 'xss', 'unsupported', 'nostats'])
      expect(marketplace.pluginList.map((p: any) => p.id)).toEqual(originalOrder)

      state.sort = 'downloads'
      state.renderResults()
      // available (1234) > installed (500) > xss (10) > unsupported/nostats (no stats, tie, catalog order)
      expect(rowIds(tab)).toEqual(['available', 'installed', 'xss', 'unsupported', 'nostats'])
      expect(marketplace.pluginList.map((p: any) => p.id)).toEqual(originalOrder)

      state.sort = 'catalog'
      state.renderResults()
      expect(rowIds(tab)).toEqual(originalOrder)
    })

    it('never triggers a network request', async () => {
      const { tab, marketplace } = setup()
      tab.show()
      await flush()
      const sort = field(tab, 'sort') as HTMLSelectElement
      selectValue(sort, 'downloads')
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
    })
  })

  it('select and input controls reflect current state', async () => {
    const { tab } = setup()
    tab.show()
    await flush()

    const search = field(tab, 'search') as HTMLInputElement
    const show = field(tab, 'show') as HTMLSelectElement
    const sort = field(tab, 'sort') as HTMLSelectElement

    expect(search.value).toBe('')
    expect(show.value).toBe('all')
    expect(sort.value).toBe('catalog')

    selectValue(show, 'installed')
    expect(show.value).toBe('installed')
    expect(rowIds(tab)).toEqual(['installed'])

    selectValue(sort, 'downloads')
    expect(sort.value).toBe('downloads')
  })

  describe('loading / error / empty states', () => {
    it('shows a loading notice while the catalog loads', () => {
      const { tab } = setup()
      tab.show()
      expect(tab.containerEl.querySelector('.typ-settings-notice--info')).not.toBeNull()
    })

    it('shows an error notice with retry when the load leaves the catalog empty, and retry reloads', async () => {
      const { tab, marketplace } = setup({ emptyLoad: true })
      tab.show()
      await flush()

      expect(tab.containerEl.querySelector('.typ-settings-notice--error')).not.toBeNull()
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)

      marketplace.loadCommunityPlugins.mockImplementationOnce(async () => {
        marketplace.pluginList = catalogList()
      })

      const retryBtn = tab.containerEl.querySelector<HTMLButtonElement>('[data-action="retry"]')!
      retryBtn.click()
      await flush()

      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(2)
      expect(tab.containerEl.querySelector('.typ-settings-notice--error')).toBeNull()
      expect(rowIds(tab).length).toBeGreaterThan(0)
    })

    it('treats a rejected load as failed, without throwing', async () => {
      const { tab } = setup({ failLoad: true })
      tab.show()
      await flush()
      expect(tab.containerEl.querySelector('.typ-settings-notice--error')).not.toBeNull()
    })

    it('shows an empty state when no plugin matches the filters', async () => {
      const { tab } = setup()
      tab.show()
      await flush()
      ;(tab as any).search = 'zz-nothing-matches-zz'
      ;(tab as any).renderResults()
      expect(tab.containerEl.querySelector('.typ-settings-empty')).not.toBeNull()
      expect(rowIds(tab)).toEqual([])
    })
  })

  it('omits facts when stats are missing, never inventing a 0 or fake value', async () => {
    const { tab } = setup()
    tab.show()
    await flush()

    // Facts render as "<label> <value>" pieces, e.g. "Size 1.0 KB".
    const facts = (row: HTMLElement) => Array.from(row.querySelectorAll('.typ-plugin-row__meta .typ-plugin-meta-piece'))
      .map(piece => piece.textContent!.replace(/\s+/g, ' ').trim())
    const label = (template: string) => template.replace('{0}', '').trim()

    const noStatsFacts = facts(resultsEl(tab).querySelector<HTMLElement>('[data-id="nostats"]')!)
    expect(noStatsFacts.some(f => f.startsWith(label(pc.lastUpdate)))).toBe(false)
    expect(noStatsFacts.some(f => f.startsWith(label(pc.size)))).toBe(false)
    expect(noStatsFacts.some(f => f.startsWith(label(pc.downloads)))).toBe(false)
    expect(noStatsFacts.join(' ')).not.toMatch(/\b0\b/)

    const fullRow = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
    const stats = statsMap().available
    const fullFacts = facts(fullRow)
    expect(fullFacts).toContain(format(pc.lastUpdate, [formatDate(stats.updated, 'en')]))
    expect(fullFacts).toContain(format(pc.size, [formatFileSize(stats.size)]))
    expect(fullFacts).toContain(format(pc.downloads, [stats.downloads.toLocaleString('en')]))
    // Values are emphasized and the repository link reads "GitHub".
    expect(fullRow.querySelector('.typ-plugin-meta-value')).not.toBeNull()
    expect(fullRow.querySelector('.typ-plugin-row__meta a')!.textContent).toBe(pc.repository)
  })

  describe('install gating', () => {
    it('disables install for unsupported plugins and shows a platform note', async () => {
      const { tab } = setup()
      tab.show()
      await flush()

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="unsupported"]')!
      const btn = row.querySelector<HTMLButtonElement>('[data-action="install-global"]')!
      expect(btn.disabled).toBe(true)
      expect(row.querySelector('[data-action="install-vault"]')).toBeNull()
      expect(row.querySelector('.typ-plugin-row__note')!.textContent)
        .toBe(format(t.unsupportedInstallNote, [platformName(OTHER)]))
    })

    it('disables folder install under global config, with a note', async () => {
      const { tab } = setup({ isUsingGlobalConfig: true })
      tab.show()
      await flush()

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
      const vaultBtn = row.querySelector<HTMLButtonElement>('[data-action="install-vault"]')!
      expect(vaultBtn.disabled).toBe(true)
      expect(row.querySelector('.typ-plugin-row__note')!.textContent).toBe(t.installVaultDisabledNote)
    })

    it('enables folder install under folder-specific config, with no note', async () => {
      const { tab } = setup({ isUsingGlobalConfig: false })
      tab.show()
      await flush()

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
      const globalBtn = row.querySelector<HTMLButtonElement>('[data-action="install-global"]')!
      const vaultBtn = row.querySelector<HTMLButtonElement>('[data-action="install-vault"]')!
      expect(globalBtn.disabled).toBe(false)
      expect(vaultBtn.disabled).toBe(false)
      expect(row.querySelector('.typ-plugin-row__note')).toBeNull()
    })

    it('installed plugin shows a Manage button that opens Installed Plugins filtered to it', async () => {
      const { tab, context } = setup()
      tab.show()
      await flush()

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="installed"]')!
      expect(row.querySelector('[data-action="install-global"]')).toBeNull()
      const manageBtn = row.querySelector<HTMLButtonElement>('[data-action="manage"]')!
      manageBtn.click()
      expect(context.showInstalled).toHaveBeenCalledWith('Installed Plugin')
    })

    it('shows an unsupported pill using the shared phrasing', async () => {
      const { tab } = setup()
      tab.show()
      await flush()
      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="unsupported"]')!
      const pillTexts = Array.from(row.querySelectorAll('.typ-pill')).map(p => p.textContent)
      expect(pillTexts).toContain(format(pc.unsupported, [platformName(CURRENT)]))
    })

    it('shows Installed + Enabled/Disabled pills for installed plugins', async () => {
      const { tab } = setup()
      tab.show()
      await flush()
      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="installed"]')!
      const pillTexts = Array.from(row.querySelectorAll('.typ-pill')).map(p => p.textContent)
      // The installed fixture is global; the pill names the location.
      expect(pillTexts).toContain(t.installedGlobal)
      expect(pillTexts).toContain(pc.enabled)
    })
  })

  describe('install flow', () => {
    it('disables buttons while installing, then notifies the catalog and re-renders as installed', async () => {
      const { tab, marketplace, context } = setup({ isUsingGlobalConfig: false })
      tab.show()
      await flush()

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
      const globalBtn = row.querySelector<HTMLButtonElement>('[data-action="install-global"]')!
      const vaultBtn = row.querySelector<HTMLButtonElement>('[data-action="install-vault"]')!
      expect(globalBtn.disabled).toBe(false)

      globalBtn.click()
      expect(globalBtn.disabled).toBe(true)
      expect(vaultBtn.disabled).toBe(true)

      await flush()

      expect(marketplace.installPlugin).toHaveBeenCalledWith(expect.objectContaining({ id: 'available' }), 'global')
      expect(Notice.success).toHaveBeenCalled()
      expect(context.catalog.notify).toHaveBeenCalledTimes(1)

      const newRow = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
      expect(newRow.querySelector('[data-action="manage"]')).not.toBeNull()
      expect(newRow.querySelector('[data-action="install-global"]')).toBeNull()
    })

    it('re-enables install buttons when the install fails', async () => {
      const { tab, marketplace, context } = setup({ isUsingGlobalConfig: false })
      tab.show()
      await flush()
      marketplace.installPlugin.mockImplementationOnce(async () => { throw new Error('boom') })

      const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
      const globalBtn = row.querySelector<HTMLButtonElement>('[data-action="install-global"]')!
      const vaultBtn = row.querySelector<HTMLButtonElement>('[data-action="install-vault"]')!

      globalBtn.click()
      await flush()

      expect(globalBtn.disabled).toBe(false)
      expect(vaultBtn.disabled).toBe(false)
      expect(context.catalog.notify).not.toHaveBeenCalled()
    })
  })

  it('Refresh reloads the catalog, calls catalog.load(true), and preserves search/show/sort', async () => {
    const { tab, marketplace, context } = setup()
    tab.show()
    await flush()

    const show = field(tab, 'show') as HTMLSelectElement
    const sort = field(tab, 'sort') as HTMLSelectElement
    selectValue(show, 'available')
    selectValue(sort, 'downloads')
    ;(tab as any).search = 'alice'
    ;(tab as any).renderResults()

    expect(rowIds(tab)).toEqual(['available'])

    const refreshBtn = tab.containerEl.querySelector<HTMLButtonElement>('[data-action="refresh"]')!
    refreshBtn.click()
    expect(context.catalog.load).toHaveBeenCalledWith(true)

    await flush()

    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(2)
    expect(rowIds(tab)).toEqual(['available'])
    expect((field(tab, 'show') as HTMLSelectElement).value).toBe('available')
    expect((field(tab, 'sort') as HTMLSelectElement).value).toBe('downloads')
  })

  it('a config switch rebuilds the DOM but restores search/show/sort from instance state, without refetching', async () => {
    const { tab, marketplace, config } = setup({ isUsingGlobalConfig: false })
    tab.show()
    await flush()

    selectValue(field(tab, 'show') as HTMLSelectElement, 'available')
    selectValue(field(tab, 'sort') as HTMLSelectElement, 'downloads')
    ;(tab as any).search = 'alice'
    ;(tab as any).renderResults()
    expect(rowIds(tab)).toEqual(['available'])

    config.isUsingGlobalConfig = true
    config.fireSwitch()

    // Rebuilt controls (new DOM nodes) read back the preserved instance state.
    expect((field(tab, 'show') as HTMLSelectElement).value).toBe('available')
    expect((field(tab, 'sort') as HTMLSelectElement).value).toBe('downloads')
    expect((field(tab, 'search') as HTMLInputElement).value).toBe('alice')
    expect(rowIds(tab)).toEqual(['available'])

    // A config switch re-renders; it does not refetch the catalog.
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)

    // The rebuilt row reflects the new (now global) config: folder install is disabled.
    const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
    expect(row.querySelector<HTMLButtonElement>('[data-action="install-vault"]')!.disabled).toBe(true)
    expect(row.querySelector('.typ-plugin-row__note')!.textContent).toBe(t.installVaultDisabledNote)
  })

  describe('downloader field', () => {
    it('is hidden when File.isNode is false', () => {
      const { tab } = setup({ fileIsNode: false })
      expect(field(tab, 'downloader')).toBeNull()
      expect(field(tab, 'githubProxy')).not.toBeNull()
    })

    it('offers Typora/Nodejs (never CLI) when File.isNode is true', () => {
      const { tab } = setup({ fileIsNode: true })
      const downloader = field(tab, 'downloader') as HTMLSelectElement
      expect(downloader).not.toBeNull()
      const options = Array.from(downloader.options).map(o => o.value)
      expect(options).toEqual(['Typora', 'Nodejs'])
    })
  })

  it('renders untrusted plugin names as text, never as markup', async () => {
    const { tab } = setup()
    tab.show()
    await flush()
    const row = resultsEl(tab).querySelector<HTMLElement>('[data-id="xss"]')!
    expect(row.querySelector('img')).toBeNull()
    expect(row.querySelector('.typ-plugin-row__name')!.textContent).toBe('<img src=x onerror=alert(1)>')
  })

  it('renders a README link and, only for installed plugins, an open-folder link', async () => {
    const { tab } = setup()
    tab.show()
    await flush()

    const availableRow = resultsEl(tab).querySelector<HTMLElement>('[data-id="available"]')!
    expect(availableRow.querySelector('.typ-plugin-row__links')!.textContent).toContain(pc.readmeShow)
    expect(availableRow.querySelector('.typ-plugin-row__links')!.textContent).not.toContain(pc.openFolder)

    const installedRow = resultsEl(tab).querySelector<HTMLElement>('[data-id="installed"]')!
    expect(installedRow.querySelector('.typ-plugin-row__links')!.textContent).toContain(pc.openFolder)
  })

  it('changing the GitHub proxy setting clears README state and reloads', async () => {
    const { tab, marketplace, settings } = setup()
    tab.show()
    await flush()
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)

    settings.set('githubProxy', 'ghproxy.net')
    expect(marketplace.clearReadmeCache).toHaveBeenCalledTimes(1)

    await flush()
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(2)
  })

  describe('stale response handling', () => {
    it('ignores a stale load response', async () => {
      const { tab, marketplace } = setup()
      let resolveLoad!: () => void
      marketplace.loadCommunityPlugins.mockImplementationOnce(() => new Promise<void>(resolve => { resolveLoad = resolve }))

      tab.show()
      expect(tab.containerEl.querySelector('.typ-settings-notice--info')).not.toBeNull()

      // Simulate a newer load having superseded this in-flight one.
      ;(tab as any)._pluginListVersion++

      resolveLoad()
      await flush()

      // The stale resolution must not have applied its (now outdated) 'ready' status.
      expect(tab.containerEl.querySelector('.typ-settings-notice--info')).not.toBeNull()
      expect(resultsEl(tab).querySelectorAll('.typ-plugin-row').length).toBe(0)
    })

    it('shares a single in-flight load across overlapping show() calls', () => {
      const { tab, marketplace } = setup()
      tab.show()
      tab.show()
      expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)
    })
  })
})
