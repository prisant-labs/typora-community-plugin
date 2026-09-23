import { Events } from 'src/common/events'
import { useService } from 'src/common/service'
import type { PluginManifest } from 'src/plugin/plugin-manifest'
import type { PluginMarketInfo, PluginStat } from 'src/plugin/plugin-marketplace'
import * as versions from 'src/utils/versions'
import { format } from 'src/utils'


/**
 * - `idle`: the catalog has not been requested yet
 * - `loading`: a request is in flight
 * - `ready`: the plugin list loaded
 * - `error`: the request failed or returned no plugins
 */
export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error'

export type PluginCatalogEvents = {
  change(): void
}

/**
 * What the modal gives the Plugin Marketplace and Installed Plugins pages.
 */
export interface PluginPagesContext {
  catalog: PluginCatalogState
  /** Open Installed Plugins filtered by a search query. */
  showInstalled(query: string): void
  /** Open Plugin Marketplace. */
  showMarketplace(): void
}


/**
 * Shared view state of installed plugins against the community catalog.
 *
 * Reads the plugin manager's marketplace, which is the instance
 * `PluginManager.updatePlugin()` uses, so a visible update is always one the
 * manager can apply. Never mutates marketplace entries.
 */
export class PluginCatalogState extends Events<PluginCatalogEvents> {

  status: CatalogStatus = 'idle'

  private _loading: Promise<void> | undefined

  constructor(
    private plugins = useService('plugin-manager'),
  ) {
    super()
  }

  private get marketplace() {
    return this.plugins.marketplace
  }

  /**
   * Load the catalog once. Concurrent calls share one request; `force`
   * reloads a catalog that already loaded or failed.
   */
  load(force = false): Promise<void> {
    if (this._loading) return this._loading
    if (this.status === 'ready' && !force) return Promise.resolve()

    this.status = 'loading'
    this.emit('change')

    this._loading = Promise.resolve()
      .then(() => this.marketplace.loadCommunityPlugins())
      .then(
        () => { this.status = this.marketplace.isLoaded ? 'ready' : 'error' },
        () => { this.status = 'error' },
      )
      .finally(() => {
        this._loading = undefined
        this.emit('change')
      })

    return this._loading
  }

  /**
   * Catalog entry of a plugin. `undefined` for local-only plugins and while the
   * catalog is not ready.
   */
  infoFor(id: string): PluginMarketInfo | undefined {
    if (this.status !== 'ready') return
    return this.marketplace.getPlugin(id)
  }

  /**
   * Download statistics of a plugin, when available.
   */
  statsFor(id: string): PluginStat | undefined {
    if (this.status !== 'ready') return
    return this.marketplace.pluginStats[id]
  }

  /**
   * Whether release statistics loaded. Without them no update can be detected.
   */
  get hasStats() {
    return this.status === 'ready'
      && Object.keys(this.marketplace.pluginStats ?? {}).length > 0
  }

  /**
   * The newest catalog version when it is newer than the installed one.
   */
  availableUpdate(manifest: PluginManifest): string | undefined {
    if (!this.hasStats) return
    const newest = this.marketplace.getPlugin(manifest.id)?.newestVersion
    if (newest && versions.compare(manifest.version, newest) < 0) {
      return newest
    }
  }

  /**
   * Installed plugins with an available update, or `undefined` while that is
   * unknown (not loaded, loading, failed, or no statistics).
   */
  pendingUpdates(): PluginManifest[] | undefined {
    if (!this.hasStats) return
    return Object.values(this.plugins.manifests)
      .filter(manifest => this.availableUpdate(manifest))
  }

  /**
   * Notify views after an install, update, uninstall or enable change.
   */
  notify() {
    this.emit('change')
  }
}

/**
 * Navigation badge for Installed Plugins: the number of pending updates, or
 * none while that number is zero or unknown.
 *
 * @param labelTemplate accessible label with a `{0}` count placeholder
 */
export function pendingUpdatesBadge(catalog: PluginCatalogState, labelTemplate: string) {
  const count = catalog.pendingUpdates()?.length ?? 0
  return count
    ? { text: String(count), label: format(labelTemplate, [count]) }
    : null
}
