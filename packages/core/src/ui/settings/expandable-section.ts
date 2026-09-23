import './expandable-section.scss'
import { Notice } from 'src/ui/components/notice'
import type { MarkdownRenderer } from 'src/ui/editor/markdown-renderer'
import type { SettingItem } from 'src/ui/settings/setting-item'
import { html } from 'src/utils'


export interface ExpandableSectionOptions {
  iconClass: string
  title: string
  labelView: string
  labelCollapse: string
  labelLoading: string
  /** Shown via `Notice.error()` when the content is missing (e.g. not found). */
  labelNotFound?: string
  fetchContent: () => Promise<string | undefined>
  mdRenderer: MarkdownRenderer
}

export type ExpandableState = 'view' | 'collapse' | 'loading'

/**
 * Render the toggle button for a state. `label` is the matching `label*` option.
 */
export type ExpandableButtonRenderer = (button: HTMLButtonElement, state: ExpandableState, label: string) => void


export class ExpandableSection {

  private _wrapperEl: HTMLElement | undefined
  private _panelEl: HTMLElement | undefined
  private readonly _options: ExpandableSectionOptions

  constructor(options: ExpandableSectionOptions) {
    this._options = options
  }

  /**
   * Create a toggle button (placed into the setting item's controls) that lazily fetches markdown content and renders it into a collapsible section under the given setting item.
   */
  addButtonTo(setting: SettingItem) {
    const { iconClass, title } = this._options

    setting.addButton(button => {
      button.title = title
      this.attach(button, setting.containerEl, (button, state, label) => {
        const icon = state === 'loading' ? 'fa-spinner fa-spin' : iconClass
        button.innerHTML = `<span class="fa ${icon}"></span> ${label}`
      })
    })
  }

  /**
   * Make an existing button toggle the section, rendering the section into `host`.
   */
  attach(button: HTMLButtonElement, host: HTMLElement, render: ExpandableButtonRenderer) {
    const { labelView, labelCollapse, labelLoading, labelNotFound } = this._options
    const labels: Record<ExpandableState, string> = {
      view: labelView,
      collapse: labelCollapse,
      loading: labelLoading,
    }

    const setState = (state: ExpandableState) => {
      render(button, state, labels[state])
      if (state !== 'loading') {
        button.setAttribute('aria-expanded', String(state === 'collapse'))
      }
    }

    const setToggleLabel = () => {
      setState(this._panelEl?.classList.contains('collapsed') ? 'view' : 'collapse')
    }

    setState('view')

    button.onclick = async () => {
      if (this._wrapperEl && this._panelEl) {
        this._panelEl.classList.toggle('collapsed')
        setToggleLabel()
        return
      }

      const resetButton = () => {
        button.disabled = false
        setState('view')
      }

      button.disabled = true
      setState('loading')

      try {
        const md = await this._options.fetchContent()
        if (!md || !button.isConnected) {
          if (button.isConnected && md === undefined) Notice.error(labelNotFound ?? '')
          resetButton()
          return
        }

        const contentEl = html`<div class="typ-expandable-content"></div>`
        this._panelEl = html`<div class="typ-expandable-panel collapsed"></div>`
        this._wrapperEl = html`<div class="typ-expandable-section"></div>`
        this._panelEl.append(contentEl)
        this._wrapperEl.append(this._panelEl)
        host.append(this._wrapperEl)

        this._options.mdRenderer.renderTo(md, contentEl)
        button.disabled = false
        requestAnimationFrame(() => {
          this._panelEl!.classList.remove('collapsed')
          setToggleLabel()
        })
      } catch {
        resetButton()
      }
    }
  }
}
