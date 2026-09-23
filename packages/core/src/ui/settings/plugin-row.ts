import './plugin-row.scss'
import { h, createPill, createButton, type PillKind } from './settings-controls'
import { smallIcon, type SmallIconName } from './settings-icons'
import type { ExpandableButtonRenderer } from './expandable-section'


export interface PluginRowPill {
  text: string
  kind: PillKind
  title?: string
}

export interface PluginRowOptions {
  id: string
  name: string
  pills?: PluginRowPill[]
  /** Controls on the heading line, right-aligned (toggle, icon buttons, primary action). */
  actions?: Node[]
  /** Controls under the heading-line actions (e.g. a second install target). */
  actionsBelow?: Node[]
  /** Short reason shown under the actions, e.g. why install is unavailable. */
  note?: string
  /** One full-width line of facts; see the `meta*` helpers. */
  meta?: Node[]
  /**
   * One full-width line of secondary links (README, local folder). Pass a
   * function to receive the row's details host, e.g. for `createReadmeLink()`.
   */
  links?: Node[] | ((detailsEl: HTMLElement) => Node[])
  description?: string
}

export interface PluginRow {
  el: HTMLElement
  /** Host for expandable content such as the README. */
  detailsEl: HTMLElement
}

/**
 * Compact plugin row shared by Plugin Marketplace and Installed Plugins:
 *
 * 1. name + status pills | actions
 * 2. icon-led metadata (full width)
 * 3. README / folder links (full width)
 * 4. description
 */
export function createPluginRow(options: PluginRowOptions): PluginRow {
  const { id, name, pills = [], actions = [], actionsBelow = [], note, meta = [], description } = options

  const detailsEl = h('div', { class: 'typ-plugin-row__details' })
  const links = typeof options.links === 'function' ? options.links(detailsEl) : options.links ?? []

  // `tabindex=-1`: focus can land on the row when the control that had it goes away.
  const el = h('article', { class: 'typ-plugin-row typ-plugin-item', attrs: { 'data-id': id, 'aria-label': name, 'tabindex': '-1' } },
    h('div', { class: 'typ-plugin-row__heading' },
      h('strong', { class: 'typ-plugin-row__name', text: name }),
      ...pills.map(p => createPill(p.text, p.kind, p.title)),
    ),
    h('div', { class: 'typ-plugin-row__actions' },
      actions.length ? h('div', { class: 'typ-plugin-row__actions-main' }, ...actions) : null,
      ...actionsBelow,
      note ? h('div', { class: 'typ-plugin-row__note', text: note }) : null,
    ),
    meta.length ? h('div', { class: 'typ-plugin-row__meta' }, h('div', { class: 'typ-plugin-row__meta-items' }, ...meta)) : null,
    links.length ? h('div', { class: 'typ-plugin-row__links' }, ...links) : null,
    description ? h('p', { class: 'typ-plugin-row__description', text: description }) : null,
    detailsEl,
  )

  return { el, detailsEl }
}

export interface RowSpec {
  key: string
  /** Rows with an unchanged signature keep their DOM (focus, open README). */
  signature: string
  render(): HTMLElement
}

export type RowCache = Map<string, { signature: string, el: HTMLElement }>

/**
 * Update a list of plugin rows in place. Unchanged rows are never detached, so
 * focus and expanded READMEs survive; changed rows are replaced, and focus that
 * was inside a replaced or removed row moves to the same control (by
 * `data-focus-key`) in its replacement, or to a neighbouring row.
 */
export function reconcileRows(container: HTMLElement, specs: RowSpec[], cache: RowCache) {
  const active = document.activeElement as HTMLElement | null
  const activeRow = active && container.contains(active) ? active.closest<HTMLElement>('.typ-plugin-row') : null
  const activeKey = activeRow?.dataset.id
  const activeControl = active?.dataset.focusKey
  const activeIndex = activeRow ? Array.from(container.children).indexOf(activeRow) : -1

  const next: HTMLElement[] = []
  const nextCache: RowCache = new Map()
  for (const spec of specs) {
    const cached = cache.get(spec.key)
    const el = cached && cached.signature === spec.signature ? cached.el : spec.render()
    next.push(el)
    nextCache.set(spec.key, { signature: spec.signature, el })
  }

  const keep = new Set<Element>(next)
  Array.from(container.children).forEach(child => { if (!keep.has(child)) child.remove() })
  next.forEach((el, i) => {
    const at = container.children[i]
    if (at !== el) container.insertBefore(el, at ?? null)
  })

  cache.clear()
  nextCache.forEach((value, key) => cache.set(key, value))

  if (activeRow && !activeRow.isConnected) {
    const replacement = activeKey ? nextCache.get(activeKey)?.el : undefined
    const target = replacement
      ? replacement.querySelector<HTMLElement>(`[data-focus-key="${activeControl}"]:not(:disabled)`)
        ?? replacement.querySelector<HTMLElement>('[data-focus-key]:not(:disabled)')
        ?? replacement
      : next[Math.min(activeIndex, next.length - 1)]
    target?.focus()
  }
}

/**
 * A metadata fact from a `{0}` template, with the value emphasized:
 * `metaValue('Installed {0}', '1.2.0')` renders "Installed **1.2.0**".
 */
export function metaValue(template: string, value: string, title?: string) {
  const [before, after = ''] = template.split('{0}')
  return h('span', { class: 'typ-plugin-meta-piece', title },
    // Keep the template's spaces in the text so it reads "Installed 1.2.0" to
    // assistive tech and when copied; the visible spacing comes from CSS.
    before ? h('span', { class: 'typ-plugin-meta-label', text: before }) : null,
    h('strong', { class: 'typ-plugin-meta-value', text: value }),
    after.trim() ? h('span', { class: 'typ-plugin-meta-label', text: after }) : null,
  )
}

/**
 * A metadata link. `href` must be built by the caller from a trusted prefix.
 */
export function metaLink(text: string, href: string, title?: string) {
  const a = h('a', { text, title })
  a.href = href
  return h('span', { class: 'typ-plugin-meta-piece' }, a)
}

export function githubRepoUrl(repo: string) {
  return 'https://github.com/' + repo.split('/').map(encodeURIComponent).join('/')
}

const PLATFORMS: Record<string, { icon: SmallIconName, name: string }> = {
  win32: { icon: 'windows', name: 'Windows' },
  darwin: { icon: 'apple', name: 'macOS' },
  linux: { icon: 'linux', name: 'Linux' },
}

export function platformName(platform: string) {
  return PLATFORMS[platform]?.name ?? platform
}

/**
 * Supported platforms as icons, e.g. `OS: [win][linux]`.
 */
export function metaPlatforms(platforms: string[], label: string) {
  const names = platforms.map(platformName).join(', ')
  const description = `${label}: ${names}`

  const icons = h('span', { class: 'typ-plugin-platforms', attrs: { 'role': 'img', 'aria-label': description } },
    ...platforms.map(p => PLATFORMS[p]
      ? h('span', { class: 'typ-plugin-platform', title: PLATFORMS[p].name }, smallIcon(PLATFORMS[p].icon))
      : h('span', { class: 'typ-plugin-platform', text: p })),
  )

  return h('span', { class: 'typ-plugin-meta-piece', title: description },
    h('span', { class: 'typ-plugin-meta-label', text: label, attrs: { 'aria-hidden': 'true' } }),
    icons,
  )
}

/**
 * Link-style button for the links line.
 */
export function createLinkButton(icon: SmallIconName, text: string, onClick?: (event: MouseEvent) => void) {
  return createButton({ kind: 'link', icon, text, onClick })
}

/**
 * `ExpandableSection.attach()` renderer for link-style README toggles.
 */
export const renderLinkToggle: ExpandableButtonRenderer = (button, state, label) => {
  button.replaceChildren(
    smallIcon(state === 'loading' ? 'refresh' : 'book'),
    h('span', { text: label }),
  )
  button.classList.toggle('is-loading', state === 'loading')
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * A readable date in the UI language, e.g. "Sep 23, 2026" / "2026年9月23日".
 */
export function formatDate(timestamp: number, locale?: string): string {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
  try {
    return new Date(timestamp).toLocaleDateString(locale || undefined, options)
  }
  catch {
    return new Date(timestamp).toLocaleDateString(undefined, options)
  }
}
