import { smallIcon, type SmallIconName } from './settings-icons'


type Child = Node | string | null | undefined | false

interface ElementProps {
  class?: string
  text?: string
  title?: string
  attrs?: Record<string, string>
}

let controlCount = 0

/**
 * Unique id for label/description wiring.
 */
export function uniqueId(prefix: string) {
  return `${prefix}-${++controlCount}`
}

/**
 * Create an element. Strings become text nodes, never markup, so untrusted
 * catalog and manifest values are safe to pass.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (props.class) el.className = props.class
  if (props.title) el.title = props.title
  if (props.text != null) el.textContent = props.text
  if (props.attrs) {
    for (const [name, value] of Object.entries(props.attrs)) el.setAttribute(name, value)
  }
  for (const child of children) {
    if (child == null || child === false) continue
    el.append(child)
  }
  return el
}

export type ButtonKind = 'default' | 'primary' | 'danger' | 'link' | 'icon'

export interface ButtonOptions {
  text?: string
  /** Accessible name. Required for icon-only buttons. */
  label?: string
  title?: string
  icon?: SmallIconName
  kind?: ButtonKind
  disabled?: boolean
  onClick?: (event: MouseEvent) => void
}

export function createButton(options: ButtonOptions) {
  const { text, label, title, icon, kind = 'default', disabled, onClick } = options
  const button = h('button', { class: `typ-settings-button typ-settings-button--${kind}` })
  button.type = 'button'
  if (icon) button.append(smallIcon(icon))
  if (text) button.append(h('span', { text }))
  if (label) button.setAttribute('aria-label', label)
  if (title ?? (kind === 'icon' ? label : undefined)) button.title = (title ?? label)!
  if (disabled) button.disabled = true
  if (onClick) button.addEventListener('click', onClick)
  return button
}

export type PillKind = 'neutral' | 'enabled' | 'disabled' | 'update' | 'unsupported' | 'local'

export function createPill(text: string, kind: PillKind = 'neutral', title?: string) {
  return h('span', { class: `typ-pill typ-pill--${kind}`, text, title })
}

/**
 * Small "i" button with a tooltip shown on hover and keyboard focus.
 */
export function createHelp(subject: string, text: string, label = subject) {
  const id = uniqueId('typ-help')
  const trigger = h('button', {
    class: 'typ-help__trigger',
    attrs: { 'type': 'button', 'aria-label': label, 'aria-describedby': id },
  }, smallIcon('info'))
  const popover = h('span', { class: 'typ-help__popover', text, attrs: { id, role: 'tooltip' } })
  return h('span', { class: 'typ-help' }, trigger, popover)
}

export interface SelectOption {
  value: string
  label: string
}

export function createSelect(options: SelectOption[], selected: string) {
  const select = h('select', { class: 'typ-settings-select' })
  for (const { value, label } of options) {
    const option = h('option', { text: label })
    option.value = value
    if (value === selected) option.selected = true
    select.append(option)
  }
  return select
}

export function createSearchInput(placeholder: string, value = '') {
  const input = h('input', { class: 'typ-settings-input' })
  input.type = 'search'
  input.placeholder = placeholder
  input.value = value
  return input
}

export interface FieldOptions {
  label: string
  control: HTMLInputElement | HTMLSelectElement
  help?: string
  helpLabel?: string
  grow?: boolean
}

/**
 * A labelled toolbar/config field: label (+ optional help) above the control.
 */
export function createField(options: FieldOptions) {
  const { label, control, help, helpLabel, grow } = options
  if (!control.id) control.id = uniqueId('typ-field')

  const labelEl = h('label', { class: 'typ-settings-field__label', text: label })
  labelEl.htmlFor = control.id

  return h('div', { class: `typ-settings-field${grow ? ' typ-settings-field--grow' : ''}` },
    h('div', { class: 'typ-settings-field__head' },
      labelEl,
      help ? createHelp(label, help, helpLabel) : null,
    ),
    control,
  )
}

/**
 * A section heading row: `<h2>` plus trailing elements (count, buttons).
 */
export function createSectionHead(title: string, ...trailing: Child[]) {
  return h('div', { class: 'typ-settings-section-head' },
    h('h2', { class: 'typ-settings-section-head__title', text: title }),
    h('div', { class: 'typ-settings-section-head__trailing' }, ...trailing),
  )
}

export type NoticeKind = 'info' | 'warning' | 'error'

/**
 * Inline status box for loading, failure and explanation states.
 */
export function createInlineNotice(kind: NoticeKind, text: string, ...actions: Child[]) {
  return h('div', {
    class: `typ-settings-notice typ-settings-notice--${kind}`,
    attrs: { role: kind === 'error' ? 'alert' : 'status' },
  },
    h('span', { class: 'typ-settings-notice__text', text }),
    ...actions,
  )
}

export function createEmptyState(text: string) {
  return h('div', { class: 'typ-settings-empty', text, attrs: { role: 'status' } })
}
