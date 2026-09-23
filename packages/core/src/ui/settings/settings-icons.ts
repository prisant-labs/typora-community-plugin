/**
 * Line icons used by the settings modal.
 *
 * All markup here is static and trusted. Never interpolate plugin or catalog
 * data into these strings; render such data with `textContent` instead.
 */

const NAV_ICONS = {
  'file-link': `<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7 9h10M7 15h10"/><circle cx="10" cy="9" r="1.5"/><circle cx="15" cy="15" r="1.5"/>`,
  'appearance': `<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none"/>`,
  'hotkey': `<path d="M9 9H6.7a2.3 2.3 0 1 1 2.3-2.3V17.3a2.3 2.3 0 1 1-2.3-2.3H17.3a2.3 2.3 0 1 1-2.3 2.3V6.7a2.3 2.3 0 1 1 2.3 2.3H9z"/>`,
  'about': `<circle cx="12" cy="12" r="8"/><path d="M12 10.5v5M12 7.7h.01"/>`,
  'marketplace': `<path d="M4 10l1.5-5h13L20 10v10H4zM4 10c1.2 1.6 2.8 1.6 4 0 1.2 1.6 2.8 1.6 4 0 1.2 1.6 2.8 1.6 4 0 1.2 1.6 2.8 1.6 4 0M9 20v-6h6v6"/>`,
  'installed': `<path d="M3.5 7L12 3l8.5 4v10L12 21l-8.5-4zM3.5 7L12 11l8.5-4M12 11v10"/>`,
  'core-plugins': `<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>`,
  'workspace': `<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M10 9v11"/>`,
  'core-plugin': `<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16M9 12h11"/>`,
  'plugin': `<path d="M9 3.5h6v3a1.5 1.5 0 0 0 3 0V6h2.5v5.5H20a1.5 1.5 0 0 0 0 3h.5V20H15v-.5a1.5 1.5 0 0 0-3 0v.5H3.5v-6H4a1.5 1.5 0 0 0 0-3h-.5V6H9z"/>`,
} as const

const SMALL_ICONS = {
  'user': `<circle cx="8" cy="5" r="2.5"/><path d="M3 14c.4-2.5 2.1-4 5-4s4.6 1.5 5 4"/>`,
  'repo': `<circle cx="4" cy="4" r="1.5"/><circle cx="12" cy="4" r="1.5"/><circle cx="8" cy="12" r="1.5"/><path d="M4 5.5v3a3.5 3.5 0 0 0 4 3M12 5.5v3a3.5 3.5 0 0 1-4 3"/>`,
  'clock': `<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>`,
  'file': `<path d="M4 1.5h5l3 3V14H4zM9 1.5v3h3M6 8h4M6 10.5h3"/>`,
  'download': `<path d="M8 1.5v8M5 7l3 3 3-3M3 12.5h10"/>`,
  'book': `<path d="M2 3.5c2-1 4-1 6 0v10c-2-1-4-1-6 0zM8 3.5c2-1 4-1 6 0v10c-2-1-4-1-6 0z"/>`,
  'folder': `<path d="M1.5 4.5h5l1.5 2h6.5v7h-13z"/>`,
  'package': `<path d="M2.5 4.5L8 2l5.5 2.5v7L8 14l-5.5-2.5zM2.5 4.5L8 7l5.5-2.5M8 7v7"/>`,
  'location': `<path d="M8 14.5s-4.5-4.2-4.5-7.5a4.5 4.5 0 0 1 9 0c0 3.3-4.5 7.5-4.5 7.5z"/><circle cx="8" cy="7" r="1.5"/>`,
  'refresh': `<path d="M13 3v3.5H9.5M3 13V9.5h3.5"/><path d="M12.6 6.5A5 5 0 0 0 3.5 5.5M3.4 9.5a5 5 0 0 0 9.1 1"/>`,
  'trash': `<path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4.5M9.3 7v4.5"/>`,
  'update': `<path d="M8 2v8M4.5 7.5L8 11l3.5-3.5M3 13h10"/>`,
  'info': `<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.9h.01"/>`,
  'windows': `<path d="M2 3l5-1v5H2zM9 2l5-1v6H9zM2 9h5v5l-5-1zM9 9h5v6l-5-1z"/>`,
  'linux': `<path d="M5 6V5a3 3 0 0 1 6 0v1l1.5 2.5V12H3.5V8.5zM5 12l-1 2h3M11 12l1 2H9"/><circle cx="6.8" cy="5" r=".3"/><circle cx="9.2" cy="5" r=".3"/>`,
  'apple': `<path d="M8.4 5.1c.3-1.7 1.4-2.7 3-3.1-.1 1.5-1.1 2.6-3 3.1M8 6c1.4 0 2-.8 3.5-.5 2.7.5 3.3 2.8 2.1 5.2-.9 1.8-1.8 3.2-3.2 3.2-.8 0-1.4-.4-2.2-.4s-1.4.4-2.2.4c-1.4 0-2.3-1.4-3.2-3.2C1.5 8.3 2.1 6 4.8 5.5 6.3 5.2 6.9 6 8 6" fill="currentColor" stroke="none"/>`,
} as const

export type NavIconName = keyof typeof NAV_ICONS
export type SmallIconName = keyof typeof SMALL_ICONS

/**
 * Create a decorative 24x24 navigation icon.
 */
export function navIcon(name: NavIconName, className = 'typ-nav__icon') {
  return createIcon(NAV_ICONS[name], '0 0 24 24', className)
}

/**
 * Create a decorative 16x16 inline icon for metadata, links and small buttons.
 */
export function smallIcon(name: SmallIconName, className = 'typ-icon-line') {
  return createIcon(SMALL_ICONS[name], '0 0 16 16', className)
}

function createIcon(shape: string, viewBox: string, className: string) {
  const el = document.createElement('span')
  el.className = className
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = `<svg viewBox="${viewBox}" focusable="false">${shape}</svg>`
  return el
}
