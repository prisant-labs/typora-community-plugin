import 'src/setup-test-env'
import { describe, it, expect, jest, afterEach } from '@jest/globals'
import { registerService } from 'src/common/service'
import { platform } from 'src/common/constants'
import { format } from 'src/utils'
import { SettingsShell, type ShellTab } from './settings-shell'
import { PluginCatalogState, pendingUpdatesBadge, type PluginPagesContext } from './plugin-catalog-state'
import { PluginManagerSettingTab } from './tabs/plugin-manager-setting-tab'
import { PluginMarketplaceSettingTab } from './tabs/plugin-marketplace-setting-tab'

declare function reqnode(id: string): any

const nodeFs = reqnode('fs')
const nodePath = reqnode('path')
const en = JSON.parse(nodeFs.readFileSync(nodePath.join(process.cwd(), 'src/locales/lang.en.json'), 'utf8'))
const t = en.settingTabs.plugins
const pc = en.settingTabs.pluginCommon

const CURRENT = platform()

// This suite wires the shell, catalog and both plugin pages by hand (mirroring
// `SettingsModal.onload()`), because `Modal` cannot be constructed under the
// test jQuery shim. These fakes stand in for `useService(...)` throughout;
// `createReadmeLink()` (used by every row with a catalog match) calls
// `useService('plugin-marketplace' | 'github' | 'markdown-renderer' | 'i18n')`
// eagerly during render, so they must be registered even though the README
// flow itself is untested here.
registerService('command-manager', (() => ({ register: jest.fn(() => jest.fn()) })) as any)
registerService('app', (() => ({ openFileWithDefaultApp: jest.fn(async () => undefined), on: jest.fn(), emit: jest.fn() })) as any)
registerService('i18n', (() => ({ locale: 'en', t: en })) as any)
registerService('github', (() => ({ proxies: [{ id: 'github' }], rawUrl: 'https://raw.githubusercontent.com/', baseUrl: 'https://github.com/' })) as any)
registerService('markdown-renderer', (() => ({ renderTo: jest.fn() })) as any)
registerService('plugin-marketplace', (() => ({ getPluginReadme: jest.fn(async () => undefined), clearReadmeCache: jest.fn() })) as any)


const labels = {
  nav: en.settingModal.navLabel,
  groups: {
    'core': en.settingModal.groupCore,
    'plugins': en.settingModal.groupPluginManagement,
    'core-plugins': en.settingModal.groupInternalPlugins,
    'community': en.settingModal.groupPlugins,
  },
  communityCount: (count: number) => format(en.settingModal.communityPageCount, [count]),
}

function manifest(overrides: Partial<Record<string, any>> = {}) {
  const id = overrides.id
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
    platforms: [CURRENT, 'darwin', 'linux'],
    position: 'global',
    dir: `/plugins/${id}`,
    ...overrides,
  }
}

const stat = (newestVersion: string) => ({ downloads: 10, updated: 1700000000000, size: 1024, [newestVersion]: 10 })

/**
 * Stands in for `PluginManager`: `marketplace` is the instance
 * `PluginCatalogState` and `updatePlugin()` share, separate from the
 * `plugin-marketplace` service instance passed to the Marketplace tab.
 */
function fakePluginManager(manifests: Record<string, any>, options: { list?: any[], stats?: Record<string, any> } = {}) {
  const marketplace = {
    pluginList: [] as any[],
    pluginStats: {} as Record<string, any>,
    get isLoaded() { return !!this.pluginList.length },
    getPlugin(id: string) { return this.pluginList.find((p: any) => p.id === id) },
    loadCommunityPlugins: jest.fn(async () => {
      marketplace.pluginList = options.list ?? []
      marketplace.pluginStats = options.stats ?? {}
    }),
  }
  const enabledPlugins: Record<string, boolean> = {}
  const plugins = {
    marketplace,
    manifests,
    enabledPlugins,
    enablePlugin: jest.fn(async (id: string) => { enabledPlugins[id] = true }),
    disablePlugin: jest.fn((id: string) => { delete enabledPlugins[id] }),
    // Resolves after moving the manifest to the catalog's newest version, like `PluginManager.updatePlugin()`.
    updatePlugin: jest.fn((id: string) => Promise.resolve().then(() => {
      const newest = marketplace.getPlugin(id)?.newestVersion
      if (newest && plugins.manifests[id]) {
        plugins.manifests[id] = { ...plugins.manifests[id], version: newest }
      }
    })),
    // Mirrors `PluginManager.uninstallPlugin()`: the manifest is deleted synchronously, before the promise settles.
    uninstallPlugin: jest.fn((id: string) => {
      delete plugins.manifests[id]
      return Promise.resolve()
    }),
  }
  return plugins
}

/** The separate `plugin-marketplace` service instance passed to the Marketplace tab. */
function fakeMarketplaceService(list: any[]) {
  const marketplace = {
    pluginList: [] as any[],
    pluginStats: {} as Record<string, any>,
    get isLoaded() { return this.pluginList.length > 0 },
    loadCommunityPlugins: jest.fn(async () => { marketplace.pluginList = list }),
    installPlugin: jest.fn(async () => { }),
    getPluginReadme: jest.fn(async () => undefined),
    clearReadmeCache: jest.fn(),
  }
  return marketplace
}

function fakeI18n() { return { locale: 'en', t: en } as any }
function fakeConfig() { return { isUsingGlobalConfig: true, on: jest.fn() } as any }
function fakeSettings() {
  const data: Record<string, any> = { downloader: 'Typora', githubProxy: 'github' }
  return { get: (key: string) => data[key], set: jest.fn((key: string, value: any) => { data[key] = value }), onChange: jest.fn() } as any
}
function fakeGithub() { return { proxies: [{ id: 'github' }], rawUrl: 'https://raw.githubusercontent.com/', baseUrl: 'https://github.com/' } as any }
function fakeMdRenderer() { return { renderTo: jest.fn() } as any }

interface SetupOptions {
  catalogList?: any[]
  catalogStats?: Record<string, any>
}

/**
 * Mirrors `SettingsModal.onload()`'s wiring: one shell, the shared plugin
 * manager, a catalog wrapping its marketplace, both plugin pages registered
 * in the 'plugins' group, and the nav badge kept in sync with the catalog.
 *
 * Three installed plugins: `alpha` and `beta` have a catalog update available;
 * `local` is installed but absent from the catalog.
 */
function setup(options: SetupOptions = {}) {
  const manifests: Record<string, any> = {
    alpha: manifest({ id: 'alpha', name: 'Alpha', version: '1.0.0' }),
    beta: manifest({ id: 'beta', name: 'Beta', version: '2.0.0' }),
    local: manifest({ id: 'local', name: 'Local', version: '1.0.0' }),
  }

  const defaultList = [
    { id: 'alpha', name: 'Alpha', description: 'Alpha plugin', author: 'A', repo: 'a/alpha', platforms: [CURRENT], newestVersion: '1.1.0' },
    { id: 'beta', name: 'Beta', description: 'Beta plugin', author: 'B', repo: 'b/beta', platforms: [CURRENT], newestVersion: '2.1.0' },
  ]
  const defaultStats = { alpha: stat('1.1.0'), beta: stat('2.1.0') }

  const plugins = fakePluginManager(manifests, {
    list: options.catalogList ?? defaultList,
    stats: options.catalogStats ?? defaultStats,
  })

  const catalog = new PluginCatalogState(plugins as any)

  const marketService = fakeMarketplaceService([
    { id: 'alpha', name: 'Alpha', description: 'Alpha plugin', author: 'A', repo: 'a/alpha', platforms: [CURRENT] },
    { id: 'beta', name: 'Beta', description: 'Beta plugin', author: 'B', repo: 'b/beta', platforms: [CURRENT] },
  ])

  const shell = new SettingsShell(labels)

  const context: PluginPagesContext = {
    catalog,
    showInstalled: query => {
      installedTab.setSearchQuery(query)
      shell.open(installedTab)
    },
    showMarketplace: () => shell.open(marketplaceTab),
  }

  const installedTab = new PluginManagerSettingTab(context, fakeConfig(), fakeI18n(), plugins as any)
  const marketplaceTab = new PluginMarketplaceSettingTab(context, fakeConfig(), fakeSettings(), fakeI18n(), fakeGithub(), plugins as any, marketService as any, fakeMdRenderer())

  shell.add(marketplaceTab, 'plugins', { icon: 'marketplace', standard: true })
  shell.add(installedTab, 'plugins', { icon: 'installed', standard: true })

  catalog.on('change', () => shell.setBadge(installedTab, pendingUpdatesBadge(catalog, en.settingModal.updateBadgeLabel)))

  return { shell, installedTab, marketplaceTab, catalog, plugins, marketService, context }
}

const flushPromises = () => new Promise<void>(resolve => setTimeout(resolve, 0))

function itemFor(shell: SettingsShell, tab: ShellTab) {
  return Array.from(shell.navEl.querySelectorAll<HTMLButtonElement>('.typ-nav__item'))
    .find(el => el.dataset.name === tab.name)!
}

function badgeElOf(shell: SettingsShell, tab: ShellTab) {
  return itemFor(shell, tab).querySelector<HTMLElement>('.typ-nav__badge')!
}

function badgeTextOf(shell: SettingsShell, tab: ShellTab): string | null {
  const el = badgeElOf(shell, tab)
  return el.hidden ? null : el.querySelector('[aria-hidden="true"]')!.textContent
}

function badgeLabelOf(shell: SettingsShell, tab: ShellTab): string | null {
  const el = badgeElOf(shell, tab)
  return el.hidden ? null : el.querySelector('.typ-sr-only')!.textContent
}

function rowFor(tab: { containerEl: HTMLElement }, name: string): HTMLElement | null {
  return Array.from(tab.containerEl.querySelectorAll<HTMLElement>('.typ-plugin-row'))
    .find(el => el.querySelector('.typ-plugin-row__name')?.textContent === name) ?? null
}

function marketRowFor(tab: { containerEl: HTMLElement }, id: string): HTMLElement | null {
  return tab.containerEl.querySelector<HTMLElement>(`.typ-plugin-marketplace-results [data-id="${id}"]`)
}

function buttonWithText(root: ParentNode, text: string): HTMLButtonElement {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find(b => b.textContent?.trim() === text)!
}

const summaryUpdatesText = (tab: PluginManagerSettingTab) =>
  tab.containerEl.querySelector('.typ-plugin-summary__updates')!.textContent

const summaryInstalledText = (tab: PluginManagerSettingTab) =>
  tab.containerEl.querySelector('.typ-plugin-summary__installed')!.textContent


describe('Settings modal integration: Installed Plugins + Plugin Marketplace', () => {

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('before the catalog loads, shows no badge and a checking-state summary (never a bare "0")', () => {
    const { shell, installedTab, catalog } = setup()
    installedTab.onshow()

    expect(catalog.status).toBe('idle')
    expect(badgeElOf(shell, installedTab).hidden).toBe(true)
    expect(summaryUpdatesText(installedTab)).toBe(t.updatesChecking)
  })

  it('once the catalog loads, the nav badge and the summary agree on 2 pending updates, and the Local pill appears', async () => {
    const { shell, installedTab, catalog } = setup()
    installedTab.onshow()
    await catalog.load()

    expect(badgeTextOf(shell, installedTab)).toBe('2')
    expect(badgeLabelOf(shell, installedTab)).toBe(format(en.settingModal.updateBadgeLabel, [2]))
    expect(summaryUpdatesText(installedTab)).toBe(format(t.updatesAvailable, [2]))
    expect(rowFor(installedTab, 'Alpha')!.querySelector('.typ-settings-button--primary')).not.toBeNull()
    expect(rowFor(installedTab, 'Beta')!.querySelector('.typ-settings-button--primary')).not.toBeNull()

    const localRow = rowFor(installedTab, 'Local')!
    expect(localRow).not.toBeNull()
    expect(localRow.querySelector('.typ-pill--local')!.textContent).toBe(pc.local)
  })

  it('updating alpha moves the badge and summary to 1 together, and drops its update button', async () => {
    const { shell, installedTab, catalog } = setup()
    installedTab.onshow()
    await catalog.load()

    rowFor(installedTab, 'Alpha')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!.click()
    await flushPromises()

    expect(badgeTextOf(shell, installedTab)).toBe('1')
    expect(summaryUpdatesText(installedTab)).toBe(format(t.updatesAvailableOne, [1]))
    expect(rowFor(installedTab, 'Alpha')!.querySelector('.typ-settings-button--primary')).toBeNull()
  })

  it('uninstalling beta (after alpha is updated) hides the badge; Marketplace then offers beta again, and Manage on alpha opens Installed filtered to it', async () => {
    const { shell, installedTab, marketplaceTab, catalog } = setup()
    installedTab.onshow()
    await catalog.load()

    // Precondition, continuing the "update" scenario: alpha already updated,
    // so beta is the only remaining pending update before it is uninstalled.
    rowFor(installedTab, 'Alpha')!.querySelector<HTMLButtonElement>('.typ-settings-button--primary')!.click()
    await flushPromises()
    expect(badgeTextOf(shell, installedTab)).toBe('1')

    rowFor(installedTab, 'Beta')!.querySelector<HTMLButtonElement>('.typ-settings-button--danger')!.click()
    await flushPromises()

    expect(badgeElOf(shell, installedTab).hidden).toBe(true)
    expect(summaryUpdatesText(installedTab)).toBe(format(t.updatesAvailable, [0]))
    expect(summaryInstalledText(installedTab)).toBe(format(t.installedCount, [2]))
    expect(rowFor(installedTab, 'Beta')).toBeNull()

    shell.open(marketplaceTab)
    await flushPromises()

    expect(itemFor(shell, marketplaceTab).getAttribute('aria-current')).toBe('page')

    const betaRow = marketRowFor(marketplaceTab, 'beta')!
    expect(betaRow.querySelector('[data-action="install-global"]')).not.toBeNull()

    const alphaRow = marketRowFor(marketplaceTab, 'alpha')!
    const manageBtn = alphaRow.querySelector<HTMLButtonElement>('[data-action="manage"]')!
    expect(manageBtn).not.toBeNull()

    manageBtn.click()

    expect(shell.activeTab).toBe(installedTab)
    expect(itemFor(shell, installedTab).getAttribute('aria-current')).toBe('page')
    expect(itemFor(shell, marketplaceTab).hasAttribute('aria-current')).toBe(false)
    expect(installedTab.containerEl.querySelectorAll('.typ-plugin-row')).toHaveLength(1)
    expect(rowFor(installedTab, 'Alpha')).not.toBeNull()
  })

  it('a failed catalog load shows unknown updates with Retry, and Retry recovers the badge', async () => {
    const { shell, installedTab, catalog, plugins } = setup({ catalogList: [], catalogStats: {} })
    installedTab.onshow()
    await catalog.load()

    expect(catalog.status).toBe('error')
    expect(badgeElOf(shell, installedTab).hidden).toBe(true)
    expect(summaryUpdatesText(installedTab)).toBe(t.updatesUnknown)

    plugins.marketplace.loadCommunityPlugins.mockImplementationOnce(async () => {
      plugins.marketplace.pluginList = [
        { id: 'alpha', name: 'Alpha', description: '', author: 'A', repo: 'a/alpha', platforms: [CURRENT], newestVersion: '1.1.0' },
        { id: 'beta', name: 'Beta', description: '', author: 'B', repo: 'b/beta', platforms: [CURRENT], newestVersion: '2.1.0' },
      ]
      plugins.marketplace.pluginStats = { alpha: stat('1.1.0'), beta: stat('2.1.0') }
    })

    buttonWithText(installedTab.containerEl, t.retry).click()
    await flushPromises()

    expect(catalog.status).toBe('ready')
    expect(badgeTextOf(shell, installedTab)).toBe('2')
  })

  it('a community settings page updates the community count independently of the pending-updates badge', async () => {
    const { shell, installedTab, catalog } = setup()
    installedTab.onshow()
    await catalog.load()
    expect(badgeTextOf(shell, installedTab)).toBe('2')

    const communityTab: ShellTab = {
      name: 'My Community Page',
      containerEl: document.createElement('div'),
      show: jest.fn(),
      hide: jest.fn(),
    }
    shell.add(communityTab, 'community')

    const countEl = shell.navEl.querySelector<HTMLElement>('[data-group="community"] .typ-nav__group-count')!
    expect(countEl.textContent).toBe('1')
    expect(countEl.getAttribute('aria-label')).toBe(format(en.settingModal.communityPageCount, [1]))
    // Different numbers, changed by different actions: adding the community
    // page did not move the pending-updates badge.
    expect(badgeTextOf(shell, installedTab)).toBe('2')
  })
})
