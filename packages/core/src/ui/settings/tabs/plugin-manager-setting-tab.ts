import './plugin-manager-setting-tab.scss'
import { useService } from 'src/common/service'
import { Notice } from 'src/ui/components/notice'
import type { PluginManifest } from 'src/plugin/plugin-manifest'
import { SettingTab } from '../setting-tab'
import { debounce, format } from 'src/utils'
import type { PluginPagesContext } from '../plugin-catalog-state'
import { h, createButton, createSearchInput, createSelect, createField, createSectionHead, createEmptyState, type SelectOption } from '../settings-controls'
import { createPluginRow, reconcileRows, metaValue, metaLink, metaPlatforms, githubRepoUrl, formatDate, type PluginRowPill, type RowCache } from '../plugin-row'
import { createReadmeLink, createOpenFolderLink } from '../plugin-links'


type ShowFilter = 'all' | 'updates' | 'enabled' | 'disabled' | 'global' | 'folder'
type PendingKind = 'update' | 'uninstall'


export class PluginManagerSettingTab extends SettingTab {

  get name() {
    return this.i18n.t.settingTabs.plugins.name
  }

  private searchQuery = ''
  private filter: ShowFilter = 'all'

  /** Ids with an update/uninstall in flight; guards repeat clicks and row removal. */
  private pendingActions = new Set<string>()
  /** Manifest snapshots kept for pending ids, since the manager removes the manifest before the underlying promise settles. */
  private pendingManifests = new Map<string, PluginManifest>()
  /** Ids with an enable/disable in flight; repeat clicks are ignored. */
  private pendingToggles = new Set<string>()
  /** Rendered rows by plugin id, so unchanged rows keep focus and open READMEs. */
  private rowCache: RowCache = new Map()

  private summaryEl!: HTMLElement
  private countEl!: HTMLElement
  private resultsEl!: HTMLElement
  private searchInputEl!: HTMLInputElement
  private showSelectEl!: HTMLSelectElement

  constructor(
    private context: PluginPagesContext,
    config = useService('config-repository'),
    private i18n = useService('i18n'),
    private plugins = useService('plugin-manager'),
  ) {
    super()

    this.containerEl.classList.add('typ-setting-tab--wide')

    setTimeout(() => {
      this.render()
      this.context.catalog.load()
    }, 1e3)

    config.on('switch', () => this.render())

    this.context.catalog.on('change', () => {
      if (!this.summaryEl) return
      this.updateSummary()
      this.updateResults()
    })
  }

  onshow() {
    this.render()
  }

  /**
   * Filter the plugin list by a search query, e.g. when navigating here from
   * the marketplace page.
   */
  setSearchQuery(query: string) {
    this.searchQuery = query
    if (this.searchInputEl) this.searchInputEl.value = query
    if (this.resultsEl) this.updateResults()
  }

  private render() {
    this.containerEl.replaceChildren()

    const t = this.i18n.t.settingTabs.plugins

    this.summaryEl = h('div', { class: 'typ-plugin-summary' })
    this.countEl = h('span', { class: 'typ-plugin-list-count' })
    this.resultsEl = h('div', { class: 'typ-plugin-results' })
    this.rowCache.clear()

    const sectionHead = createSectionHead(t.pluginList, this.countEl)
    const toolbarEl = this.buildToolbar()

    this.containerEl.append(this.summaryEl, sectionHead, toolbarEl, this.resultsEl)

    this.updateSummary()
    this.updateResults()
  }

  private buildToolbar(): HTMLElement {
    const t = this.i18n.t.settingTabs.plugins
    const pc = this.i18n.t.settingTabs.pluginCommon

    this.searchInputEl = createSearchInput(t.searchPlaceholder, this.searchQuery)
    this.searchInputEl.oninput = debounce(() => {
      this.searchQuery = this.searchInputEl.value
      this.updateResults()
    }, 400)
    const searchField = createField({ label: t.search, control: this.searchInputEl, grow: true })

    const showOptions: SelectOption[] = [
      { value: 'all', label: t.showAll },
      { value: 'updates', label: t.showUpdates },
      { value: 'enabled', label: t.showEnabled },
      { value: 'disabled', label: t.showDisabled },
      { value: 'global', label: pc.locationGlobal },
      { value: 'folder', label: pc.locationFolder },
    ]
    this.showSelectEl = createSelect(showOptions, this.filter)
    this.showSelectEl.onchange = () => {
      this.filter = this.showSelectEl.value as ShowFilter
      this.updateResults()
    }
    const showField = createField({ label: t.show, control: this.showSelectEl })

    return h('div', { class: 'typ-settings-toolbar' }, searchField, showField)
  }

  private updateSummary() {
    const t = this.i18n.t.settingTabs.plugins
    const { catalog } = this.context
    const installedCount = Object.keys(this.plugins.manifests).length

    const pieces: Node[] = [
      countText('typ-plugin-summary__installed', t.installedCount, installedCount),
    ]

    const pending = catalog.pendingUpdates()
    if (pending !== undefined) {
      const el = countText('typ-plugin-summary__updates', pending.length === 1 ? t.updatesAvailableOne : t.updatesAvailable, pending.length)
      el.classList.toggle('has-updates', pending.length > 0)
      pieces.push(el)
    }
    else if (catalog.status === 'idle' || catalog.status === 'loading') {
      pieces.push(h('span', { class: 'typ-plugin-summary__updates', text: t.updatesChecking }))
    }
    else {
      pieces.push(
        h('span', { class: 'typ-plugin-summary__updates', text: t.updatesUnknown }),
        createButton({ text: t.retry, onClick: () => this.context.catalog.load(true) }),
      )
    }

    const browseButton = createButton({ text: t.browseMarketplace, onClick: () => this.context.showMarketplace() })
    browseButton.classList.add('typ-plugin-summary__browse')
    pieces.push(browseButton)

    this.summaryEl.replaceChildren(...pieces)
  }

  private updateResults() {
    const t = this.i18n.t.settingTabs.plugins
    const { plugins } = this

    // A pending uninstall/update can make the manager delete the manifest before its
    // promise settles; `pendingManifests` keeps the row visible (and, on failure, still
    // visible afterwards) until `performAction()` explicitly drops the cache entry.
    const ids = new Set<string>([...Object.keys(plugins.manifests), ...this.pendingManifests.keys()])
    const all = Array.from(ids)
      .map(id => plugins.manifests[id] ?? this.pendingManifests.get(id))
      .filter((m): m is PluginManifest => !!m)
      .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id))

    const query = this.searchQuery.trim().toLowerCase()
    const filtered = all.filter(m => this.matchesFilter(m) && this.matchesQuery(m, query))

    this.countEl.textContent = format(t.shownCount, [filtered.length, all.length])

    if (!filtered.length) {
      this.rowCache.clear()
      this.resultsEl.replaceChildren(createEmptyState(all.length ? t.emptyFiltered : t.emptyInstalled))
      return
    }
    if (!this.resultsEl.querySelector('.typ-plugin-row')) this.resultsEl.replaceChildren()

    reconcileRows(this.resultsEl, filtered.map(m => ({
      key: m.id,
      signature: this.rowSignature(m),
      render: () => this.renderRow(m),
    })), this.rowCache)
  }

  /**
   * Everything a row renders from; a row is rebuilt only when this changes.
   */
  private rowSignature(manifest: PluginManifest) {
    const { catalog } = this.context
    const id = manifest.id
    const info = catalog.infoFor(id)
    const stats = catalog.statsFor(id)
    return JSON.stringify([
      manifest.name, manifest.version, manifest.position, manifest.author, manifest.repo, manifest.description, manifest.platforms,
      // Enabled state is not part of it: `syncEnabledState()` updates that in place.
      this.pendingActions.has(id), catalog.status,
      catalog.availableUpdate(manifest), info?.description, info?.platforms, info?.newestVersion,
      stats?.updated,
    ])
  }

  private matchesFilter(manifest: PluginManifest): boolean {
    const { plugins } = this
    switch (this.filter) {
      case 'updates': return !!this.context.catalog.availableUpdate(manifest)
      case 'enabled': return !!plugins.enabledPlugins[manifest.id]
      case 'disabled': return !plugins.enabledPlugins[manifest.id]
      case 'global': return manifest.position === 'global'
      case 'folder': return manifest.position === 'vault'
      default: return true
    }
  }

  private matchesQuery(manifest: PluginManifest, query: string): boolean {
    if (!query) return true
    const info = this.context.catalog.infoFor(manifest.id)
    const description = info?.description || manifest.description
    return [manifest.name, description, manifest.author].some(s => s?.toLowerCase().includes(query))
  }

  private renderRow(manifest: PluginManifest): HTMLElement {
    const { plugins } = this
    const { catalog } = this.context
    const t = this.i18n.t.settingTabs.plugins
    const pc = this.i18n.t.settingTabs.pluginCommon
    const id = manifest.id
    const name = manifest.name || manifest.id
    const info = catalog.infoFor(id)
    const stats = catalog.statsFor(id)
    const newest = catalog.availableUpdate(manifest)
    const isEnabled = !!plugins.enabledPlugins[id]
    const isPending = this.pendingActions.has(id)

    const pills: PluginRowPill[] = [
      { text: isEnabled ? pc.enabled : pc.disabled, kind: isEnabled ? 'enabled' : 'disabled' },
    ]
    if (newest) pills.push({ text: pc.updateAvailable, kind: 'update' })
    if (catalog.status === 'ready' && !info) pills.push({ text: pc.local, kind: 'local', title: pc.localTitle })

    const toggle = h('input', { attrs: { type: 'checkbox', 'aria-label': format(t.enablePlugin, [name]) } })
    toggle.dataset.focusKey = 'toggle'
    toggle.checked = isEnabled
    toggle.disabled = isPending
    if (this.pendingToggles.has(id)) toggle.setAttribute('aria-busy', 'true')
    toggle.onclick = event => {
      // Ignore repeat clicks while enabling/disabling: `enablePlugin()` awaits the
      // plugin import, and a second call would load the plugin twice.
      if (this.pendingActions.has(id) || this.pendingToggles.has(id)) {
        event.preventDefault()
        return
      }
      this.pendingToggles.add(id)
      toggle.setAttribute('aria-busy', 'true')
      const done = toggle.checked ? plugins.enablePlugin(id) : plugins.disablePlugin(id)
      // Keep the user's choice visible until the manager settles; it can refuse
      // (e.g. the plugin needs a newer core), so re-sync afterwards. The row is
      // updated in place so keyboard focus and open READMEs survive.
      Promise.resolve(done).finally(() => {
        this.pendingToggles.delete(id)
        const current = this.rowCache.get(id)?.el.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? toggle
        current.removeAttribute('aria-busy')
        this.syncEnabledState(current, id)
        this.updateResults()
      })
    }

    const actions: Node[] = [toggle]
    if (newest) {
      actions.push(createButton({
        kind: 'primary',
        text: format(t.update, [newest]),
        disabled: isPending,
        onClick: () => this.performAction(manifest, 'update'),
      }))
      ;(actions[actions.length - 1] as HTMLElement).dataset.focusKey = 'update'
    }
    const uninstallButton = createButton({
      kind: 'icon',
      icon: 'trash',
      label: format(t.uninstall, [name]),
      disabled: isPending,
      onClick: () => this.performAction(manifest, 'uninstall'),
    })
    uninstallButton.dataset.focusKey = 'uninstall'
    uninstallButton.classList.add('typ-settings-button--danger')
    actions.push(uninstallButton)

    // One line of facts, Outline View header style: "By x · Installed y · Latest z · ... · GitHub".
    // Size and download counts are marketplace facts; they stay on that page.
    const latest = catalog.hasStats ? info?.newestVersion : undefined
    const meta: Node[] = []
    if (manifest.author) meta.push(metaValue(pc.by, manifest.author))
    meta.push(metaValue(pc.installedVersion, manifest.version))
    if (latest) meta.push(metaValue(pc.latestVersion, latest))
    if (stats?.updated) meta.push(metaValue(pc.lastUpdate, formatDate(stats.updated, this.i18n.locale)))
    const platforms = info?.platforms ?? manifest.platforms
    if (platforms?.length) meta.push(metaPlatforms(platforms, pc.os))
    meta.push(metaValue(pc.location, manifest.position === 'vault' ? pc.locationFolder : pc.locationGlobal))
    if (manifest.repo) meta.push(metaLink(pc.repository, githubRepoUrl(manifest.repo)))

    const row = createPluginRow({
      id,
      name,
      pills,
      actions,
      meta,
      links: detailsEl => [
        info && createReadmeLink(info, detailsEl),
        createOpenFolderLink(manifest),
      ].filter((el): el is HTMLButtonElement => !!el),
      description: info?.description || manifest.description,
    })

    return row.el
  }

  private syncEnabledState(toggle: HTMLInputElement, id: string) {
    const pc = this.i18n.t.settingTabs.pluginCommon
    const isEnabled = !!this.plugins.enabledPlugins[id]
    toggle.checked = isEnabled

    const pill = toggle.closest('.typ-plugin-row')?.querySelector('.typ-pill--enabled, .typ-pill--disabled')
    if (pill) {
      pill.className = `typ-pill typ-pill--${isEnabled ? 'enabled' : 'disabled'}`
      pill.textContent = isEnabled ? pc.enabled : pc.disabled
    }
  }

  private performAction(manifest: PluginManifest, action: PendingKind) {
    const id = manifest.id
    if (this.pendingActions.has(id)) return

    this.pendingActions.add(id)
    this.pendingManifests.set(id, manifest)
    this.updateResults()

    const promise = action === 'update'
      ? this.plugins.updatePlugin(id)
      : this.plugins.uninstallPlugin(id)

    promise.then(
      () => {
        this.pendingActions.delete(id)
        this.pendingManifests.delete(id)
        this.context.catalog.notify()
        this.updateResults()
      },
      (error) => {
        this.pendingActions.delete(id)
        // The manager may already have dropped the manifest (it does so before
        // its promise settles), so show what the manager reports now rather
        // than a row whose controls no longer work.
        this.pendingManifests.delete(id)
        // `uninstallPlugin()` rejects from `fs.remove` without any notice. An update
        // can fail before its install step (version lookup, removing the old
        // version) without one too, so always say which plugin failed; a failed
        // download may additionally show the marketplace's own error.
        const t = this.i18n.t.settingTabs.plugins
        Notice.error(action === 'update'
          ? format(t.updateFailed, [manifest.name || id, error?.message ?? ''])
          : error?.message ?? String(error))
        this.context.catalog.notify()
        this.updateResults()
      },
    )
  }
}


/**
 * Text with an emphasized count, e.g. "**3** installed", from a `{0}` template.
 */
function countText(className: string, template: string, count: number) {
  const [before, after = ''] = template.split('{0}')
  return h('span', { class: className }, before, h('strong', { text: String(count) }), after)
}
