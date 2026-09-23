import './settings-modal.scss'
import { useService } from 'src/common/service'
import { Modal } from "src/ui/components/modal"
import { format } from 'src/utils'
import type { SettingTab } from './setting-tab'
import { SettingsShell, type SettingsGroupId } from './settings-shell'
import type { NavIconName } from './settings-icons'
import { PluginCatalogState, pendingUpdatesBadge, type PluginPagesContext } from './plugin-catalog-state'
import { HotkeySettingTab } from "./tabs/hotkey-setting-tab"
import { FileLinkSettingTab } from './tabs/file-link-setting-tab'
import { AppearanceSettingTab } from "./tabs/appearance-setting-tab"
import { InternalPluginsManagerSettingTab } from './tabs/internal-plugin-manager-setting-tab'
import { PluginMarketplaceSettingTab } from './tabs/plugin-marketplace-setting-tab'
import { PluginManagerSettingTab } from "./tabs/plugin-manager-setting-tab"
import { AboutTab } from './tabs/about-tab'
import { WorkspaceSettingTab } from './tabs-plugin/workspace'
import { Component } from 'src/common/component'


/**
 * @example
 *
 * ```js
 * // Get instance
 * const modal = app.workspace.getViewByType(SettingsModal)
 * ```
 */
export class SettingsModal extends Component {

  private modal!: Modal

  private shell!: SettingsShell<SettingTab>

  private catalog!: PluginCatalogState

  get activeTab(): SettingTab | undefined {
    return this.shell?.activeTab
  }

  constructor(
    private config = useService('config-repository'),
    private i18n = useService('i18n'),
    private commands = useService('command-manager'),
  ) {
    super()

    config.on('switch', () => {
      if (!this.modal) return

      const t = i18n.t.settingModal
      this.modal.setHeader(
        this.config.isUsingGlobalConfig
          ? t.titleGlobal
          : t.titleVault)

      const first = this.shell.tabs()[0]
      if (first) this.openTab(first)
    })
  }

  onload() {
    const t = this.i18n.t.settingModal

    this.register(
      this.commands.register({
        id: 'settings:open',
        title: t.commandOpen,
        scope: 'global',
        hotkey: 'Ctrl+.',
        callback: () => this.modal.open(),
      }))

    this.shell = new SettingsShell<SettingTab>({
      nav: t.navLabel,
      groups: {
        'core': t.groupCore,
        'plugins': t.groupPluginManagement,
        'core-plugins': t.groupInternalPlugins,
        'community': t.groupPlugins,
      },
      communityCount: count => format(t.communityPageCount, [count]),
    })

    this.modal = new Modal({
      className: 'typ-settings-modal'
    })
      .then(el => {
        // fix: clicking on the link in setting modal (out of editor) will close Typora unexpectly
        el.addEventListener('click', event => {
          const anchorEl = (event.target as HTMLElement).closest('a')
          if (anchorEl && anchorEl.getAttribute('href')) {
            event.preventDefault()
            event.stopPropagation()
            useService('app').openLink(anchorEl.getAttribute('href')!)
          }
        })
      })
      .setHeader(this.config.isUsingGlobalConfig
        ? t.titleGlobal
        : t.titleVault
      )
      .setBody(body => {
        body.append(this.shell.navEl, this.shell.mainEl)
      })

    super.onload()

    this.catalog = new PluginCatalogState()

    const context: PluginPagesContext = {
      catalog: this.catalog,
      showInstalled: query => {
        installedTab.setSearchQuery(query)
        this.openTab(installedTab)
      },
      showMarketplace: () => this.openTab(marketplaceTab),
    }
    const installedTab = new PluginManagerSettingTab(context)
    const marketplaceTab = new PluginMarketplaceSettingTab(context)

    this.addBuiltinTab(new FileLinkSettingTab(), 'core', 'file-link')
    this.addBuiltinTab(new AppearanceSettingTab(), 'core', 'appearance')
    this.addBuiltinTab(new HotkeySettingTab(), 'core', 'hotkey')
    this.addBuiltinTab(new AboutTab(), 'core', 'about')
    this.addBuiltinTab(marketplaceTab, 'plugins', 'marketplace')
    this.addBuiltinTab(installedTab, 'plugins', 'installed')
    this.addBuiltinTab(new InternalPluginsManagerSettingTab(), 'core-plugins', 'core-plugins')

    this.register(
      this.catalog.on('change', () => this.updateInstalledBadge(installedTab)))

    setTimeout(() => {
      const first = this.shell.tabs()[0]
      if (first && !this.activeTab) this.openTab(first)
    })
  }

  private addBuiltinTab(tab: SettingTab, group: SettingsGroupId, icon: NavIconName) {
    // @deprecated
    tab.load()

    return this.shell.add(tab, group, { icon, standard: true })
  }

  private updateInstalledBadge(tab: SettingTab) {
    const t = this.i18n.t.settingModal
    this.shell.setBadge(tab, pendingUpdatesBadge(this.catalog, t.updateBadgeLabel))
  }

  /**
   * Add a settings page to the "Community Plugins" group.
   *
   * The modal renders the navigation item and the page header (group and
   * `tab.name`); the tab only renders its own sections and settings.
   *
   * @returns function to remove the page
   */
  addTab(tab: SettingTab) {
    // @deprecated
    tab.load()

    return this.shell.add(tab, 'community', { icon: 'plugin' })
  }

  /**
   * Add a settings page of a core plugin to the "Core Plugins" group.
   *
   * @returns function to remove the page
   */
  addCorePluginTab(tab: SettingTab) {
    // @deprecated
    tab.load()

    return this.shell.add(tab, 'core-plugins', {
      icon: tab instanceof WorkspaceSettingTab ? 'workspace' : 'core-plugin',
      standard: true,
    })
  }

  removeTab(tab: SettingTab) {
    this.shell.remove(tab)
  }

  openTab(tab: SettingTab) {
    this.shell.open(tab)
  }
}
