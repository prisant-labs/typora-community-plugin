import { useService } from "src/common/service"
import { platform } from "src/common/constants"
import type { PluginMarketInfo } from "src/plugin/plugin-marketplace"
import { SettingTab } from "../setting-tab"
import { debounce, format } from "src/utils"
import { Downloader } from "src/net/net"
import { File } from "typora"
import { Notice } from "src/ui/components/notice"
import type { PluginPagesContext } from "../plugin-catalog-state"
import { h, createField, createSelect, createSearchInput, createSectionHead, createButton, createInlineNotice, createEmptyState } from "../settings-controls"
import { createPluginRow, reconcileRows, metaValue, metaLink, metaPlatforms, platformName, githubRepoUrl, formatFileSize, formatDate } from "../plugin-row"
import type { PluginRowPill, RowCache } from "../plugin-row"
import { createReadmeLink, createOpenFolderLink } from "../plugin-links"


export type PluginMarketplaceSettings = {
  downloader: string
  githubProxy: string
}

export const DEFAULT_PLUGIN_MARKETPLACE_SETTINGS: PluginMarketplaceSettings = {
  downloader: File.isNode ? 'Typora' : 'CLI',
  githubProxy: 'github',
}

type ShowFilter = 'all' | 'available' | 'installed' | 'unsupported'
type SortField = 'catalog' | 'updated' | 'downloads'
type ListStatus = 'idle' | 'loading' | 'ready' | 'error'

export class PluginMarketplaceSettingTab extends SettingTab {

  get name() {
    return this.i18n.t.settingTabs.pluginMarketplace.name
  }

  private search = ''
  private showFilter: ShowFilter = 'all'
  private sort: SortField = 'catalog'
  private status: ListStatus = 'idle'

  private countEl!: HTMLElement
  private resultsEl!: HTMLElement
  private refreshBtn!: HTMLButtonElement
  /** Rendered rows by plugin id, so unchanged rows keep focus and open READMEs. */
  private rowCache: RowCache = new Map()

  private _loadPromise: Promise<void> | undefined
  private _pluginListVersion = 0

  constructor(
    private context: PluginPagesContext,
    private config = useService('config-repository'),
    private settings = useService('settings'),
    private i18n = useService('i18n'),
    private github = useService('github'),
    private plugins = useService('plugin-manager'),
    private marketplace = useService('plugin-marketplace'),
    private mdRenderer = useService('markdown-renderer'),
  ) {
    super()

    this.containerEl.classList.add('typ-setting-tab--wide')

    settings.onChange('githubProxy', () => {
      this.removeRenderedReadmes()
      this.marketplace.clearReadmeCache()
      this.loadPluginList()
    })

    this.render()
    config.on('switch', () => {
      this.containerEl.innerHTML = ''
      this.render()
    })
  }

  onshow() {
    this.loadPluginList()
  }

  private render() {
    const t = this.i18n.t.settingTabs.pluginMarketplace
    const { settings } = this

    const configFields: HTMLElement[] = []

    if (File.isNode) {
      const downloaderSelect = createSelect(
        Object.values(Downloader).filter(d => d !== 'CLI').map(d => ({ value: d, label: d })),
        settings.get('downloader'))
      downloaderSelect.dataset.field = 'downloader'
      downloaderSelect.addEventListener('change', () => settings.set('downloader', downloaderSelect.value))
      configFields.push(createField({ label: t.downloader, control: downloaderSelect, help: t.downloaderDesc }))
    }

    const proxySelect = createSelect(
      this.github.proxies.map(p => ({ value: p.id, label: p.id })),
      settings.get('githubProxy'))
    proxySelect.dataset.field = 'githubProxy'
    proxySelect.addEventListener('change', () => settings.set('githubProxy', proxySelect.value))
    configFields.push(createField({ label: t.githubProxy, control: proxySelect, help: t.githubProxyDesc }))

    this.containerEl.append(h('div', { class: 'typ-settings-toolbar' }, ...configFields))

    const locationText = format(t.installLocationInfo, [this.i18n.t.config.commandUseVaultConfig])
    this.containerEl.append(createInlineNotice('info', locationText))

    this.countEl = h('span', { class: 'typ-plugin-marketplace-count' })
    this.refreshBtn = createButton({ icon: 'refresh', text: t.refresh, onClick: () => this.onRefresh() })
    this.refreshBtn.dataset.action = 'refresh'
    this.containerEl.append(createSectionHead(t.pluginList, this.countEl, this.refreshBtn))

    const searchInput = createSearchInput(t.searchPlaceholder, this.search)
    searchInput.dataset.field = 'search'
    searchInput.addEventListener('input', debounce(() => {
      this.search = searchInput.value
      this.renderResults()
    }, 400))
    const searchField = createField({ label: t.searchPlugin, control: searchInput, grow: true })

    const showSelect = createSelect([
      { value: 'all', label: t.showAll },
      { value: 'available', label: t.showAvailable },
      { value: 'installed', label: t.showInstalled },
      { value: 'unsupported', label: t.showUnsupported },
    ], this.showFilter)
    showSelect.dataset.field = 'show'
    showSelect.addEventListener('change', () => {
      this.showFilter = showSelect.value as ShowFilter
      this.renderResults()
    })
    const showField = createField({ label: t.showLabel, control: showSelect, help: t.showDesc })

    const sortSelect = createSelect([
      { value: 'catalog', label: t.sortCatalog },
      { value: 'updated', label: t.sortUpdated },
      { value: 'downloads', label: t.sortDownloads },
    ], this.sort)
    sortSelect.dataset.field = 'sort'
    sortSelect.addEventListener('change', () => {
      this.sort = sortSelect.value as SortField
      this.renderResults()
    })
    const sortField = createField({ label: t.sortLabel, control: sortSelect, help: t.sortDesc })

    this.containerEl.append(h('div', { class: 'typ-settings-toolbar' }, searchField, showField, sortField))

    this.resultsEl = h('div', { class: 'typ-plugin-marketplace-results' })
    this.rowCache.clear()
    this.containerEl.append(this.resultsEl)

    this.renderResults()
  }

  private onRefresh() {
    const button = this.refreshBtn
    button.disabled = true
    this.resultsEl.setAttribute('aria-busy', 'true')

    Promise.all([this.loadPluginList(), this.context.catalog.load(true)])
      .finally(() => {
        button.disabled = false
        this.resultsEl.removeAttribute('aria-busy')
      })
  }

  /**
   * Load the plugin catalog. A single in-flight request is shared across
   * calls; a stale response (superseded by a later call) is ignored.
   */
  private loadPluginList(): Promise<void> {
    const version = ++this._pluginListVersion
    // Keep an already loaded list visible while it reloads in the background.
    if (this.status !== 'ready') {
      this.status = 'loading'
      this.renderResults()
    }

    if (!this._loadPromise) {
      this._loadPromise = this.marketplace.loadCommunityPlugins()
        .catch(() => { })
        .finally(() => { this._loadPromise = undefined })
    }

    return this._loadPromise.then(() => {
      if (version !== this._pluginListVersion) return
      this.status = this.marketplace.isLoaded ? 'ready' : 'error'
      this.renderResults()
    })
  }

  private removeRenderedReadmes() {
    this.resultsEl?.querySelectorAll('.typ-expandable-section').forEach(el => el.remove())
  }

  private matchesSearch(info: PluginMarketInfo, query: string): boolean {
    if (!query) return true
    const q = query.toLowerCase()
    return [info.name, info.description, info.author, info.repo]
      .some(v => (v ?? '').toLowerCase().includes(q))
  }

  private matchesShow(info: PluginMarketInfo): boolean {
    const supported = info.platforms.includes(platform())
    const installed = !!this.plugins.manifests[info.id]
    switch (this.showFilter) {
      case 'available': return supported && !installed
      case 'installed': return installed
      case 'unsupported': return !supported
      default: return true
    }
  }

  private filteredList(): PluginMarketInfo[] {
    const query = this.search.trim()
    return this.marketplace.pluginList.filter(info => this.matchesSearch(info, query) && this.matchesShow(info))
  }

  /**
   * Returns a new array; never mutates `marketplace.pluginList`.
   */
  private sortedList(list: PluginMarketInfo[]): PluginMarketInfo[] {
    if (this.sort === 'catalog') return list
    const stats = this.marketplace.pluginStats
    const key = this.sort === 'updated' ? 'updated' : 'downloads'
    return [...list].sort((a, b) => (stats[b.id]?.[key] ?? 0) - (stats[a.id]?.[key] ?? 0))
  }

  private renderResults() {
    const t = this.i18n.t.settingTabs.pluginMarketplace

    if (this.status !== 'ready') {
      this.rowCache.clear()
      this.resultsEl.replaceChildren()
    }

    if (this.status === 'idle') {
      this.countEl.textContent = ''
      return
    }

    if (this.status === 'loading') {
      this.countEl.textContent = ''
      this.resultsEl.append(createInlineNotice('info', t.loading))
      return
    }

    if (this.status === 'error') {
      this.countEl.textContent = ''
      const retryBtn = createButton({ text: t.retry, onClick: () => this.loadPluginList() })
      retryBtn.dataset.action = 'retry'
      this.resultsEl.append(createInlineNotice('error', t.loadFailed, retryBtn))
      return
    }

    const filtered = this.filteredList()
    const sorted = this.sortedList(filtered)
    this.countEl.textContent = format(t.resultCount, [sorted.length, this.marketplace.pluginList.length])

    if (!sorted.length) {
      this.rowCache.clear()
      this.resultsEl.replaceChildren(createEmptyState(t.noResults))
      return
    }
    if (!this.resultsEl.querySelector('.typ-plugin-row')) this.resultsEl.replaceChildren()

    reconcileRows(this.resultsEl, sorted.map(info => ({
      key: info.id,
      signature: this.rowSignature(info),
      render: () => this.renderRow(info),
    })), this.rowCache)
  }

  /**
   * Everything a row renders from; a row is rebuilt only when this changes.
   */
  private rowSignature(info: PluginMarketInfo) {
    const manifest = this.plugins.manifests[info.id]
    const stats = this.marketplace.pluginStats[info.id]
    return JSON.stringify([
      info.name, info.author, info.repo, info.description, info.platforms, info.newestVersion,
      manifest && [manifest.version, manifest.position, !!this.plugins.enabledPlugins[info.id]],
      this.config.isUsingGlobalConfig,
      stats && [stats.updated, stats.size, stats.downloads],
    ])
  }

  private renderRow(info: PluginMarketInfo): HTMLElement {
    const t = this.i18n.t.settingTabs.pluginMarketplace
    const pc = this.i18n.t.settingTabs.pluginCommon
    const manifest = this.plugins.manifests[info.id]
    const isInstalled = !!manifest
    const isSupported = info.platforms.includes(platform())
    const stats = this.marketplace.pluginStats[info.id]

    const pills: PluginRowPill[] = []
    if (isInstalled) {
      pills.push({ text: manifest!.position === 'vault' ? t.installedFolder : t.installedGlobal, kind: 'neutral' })
      const enabled = !!this.plugins.enabledPlugins[info.id]
      pills.push({ text: enabled ? pc.enabled : pc.disabled, kind: enabled ? 'enabled' : 'disabled' })
    }
    if (!isSupported) {
      pills.push({ text: format(pc.unsupported, [platformName(platform())]), kind: 'unsupported' })
    }

    let actions: HTMLElement[] = []
    let actionsBelow: HTMLElement[] = []
    let note: string | undefined

    if (isInstalled) {
      const manageBtn = createButton({ text: t.manage, onClick: () => this.context.showInstalled(info.name) })
      manageBtn.dataset.action = 'manage'
      manageBtn.dataset.focusKey = 'manage'
      actions = [manageBtn]
    }
    else if (!isSupported) {
      const globalBtn = createButton({ text: t.installToGlobal, kind: 'primary', title: t.installToGlobalDesc, disabled: true })
      globalBtn.dataset.action = 'install-global'
      globalBtn.dataset.focusKey = 'install-global'
      actions = [globalBtn]
      note = format(t.unsupportedInstallNote, [info.platforms.map(platformName).join(', ')])
    }
    else {
      const vaultDisabled = this.config.isUsingGlobalConfig

      const globalBtn = createButton({ text: t.installToGlobal, kind: 'primary', title: t.installToGlobalDesc })
      globalBtn.dataset.action = 'install-global'
      globalBtn.dataset.focusKey = 'install-global'
      const vaultBtn = createButton({ text: t.installToVault, title: t.installToVaultDesc, disabled: vaultDisabled })
      vaultBtn.dataset.action = 'install-vault'
      vaultBtn.dataset.focusKey = 'install-vault'

      const buttons = [globalBtn, vaultBtn]
      globalBtn.addEventListener('click', () => this.doInstall(info, 'global', buttons))
      vaultBtn.addEventListener('click', () => this.doInstall(info, 'vault', buttons))

      actions = [globalBtn]
      actionsBelow = [vaultBtn]
      if (vaultDisabled) note = t.installVaultDisabledNote
    }

    // One line of facts, Outline View header style: "By x · Installed y · Latest z · ... · GitHub".
    const locale = this.i18n.locale
    const meta: Node[] = []
    meta.push(metaValue(pc.by, info.author))
    if (isInstalled) meta.push(metaValue(pc.installedVersion, manifest!.version))
    if (info.newestVersion) meta.push(metaValue(pc.latestVersion, info.newestVersion))
    if (stats?.updated) meta.push(metaValue(pc.lastUpdate, formatDate(stats.updated, locale)))
    if (typeof stats?.size === 'number') meta.push(metaValue(pc.size, formatFileSize(stats.size)))
    if (typeof stats?.downloads === 'number') meta.push(metaValue(pc.downloads, stats.downloads.toLocaleString(locale)))
    meta.push(metaPlatforms(info.platforms, pc.os))
    meta.push(metaLink(pc.repository, githubRepoUrl(info.repo)))

    const row = createPluginRow({
      id: info.id,
      name: info.name || info.id,
      pills,
      actions,
      actionsBelow,
      note,
      meta,
      links: detailsEl => isInstalled
        ? [createReadmeLink(info, detailsEl), createOpenFolderLink(manifest!)]
        : [createReadmeLink(info, detailsEl)],
      description: info.description,
    })

    return row.el
  }

  private async doInstall(info: PluginMarketInfo, pos: 'global' | 'vault', buttons: HTMLButtonElement[]) {
    const wasDisabled = buttons.map(b => b.disabled)
    buttons.forEach(b => b.disabled = true)
    try {
      await this.marketplace.installPlugin(info, pos)
      Notice.success(format(this.i18n.t.pluginMarketplace.installSuccessful, info))
      this.context.catalog.notify()
      this.renderResults()
    } catch {
      // `installPlugin()` already reported the error.
      buttons.forEach((b, i) => b.disabled = wasDisabled[i])
    }
  }
}
