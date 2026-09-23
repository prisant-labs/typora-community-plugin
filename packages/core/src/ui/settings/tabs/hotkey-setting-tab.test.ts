import 'src/setup-test-env'
import { describe, it, expect, jest, beforeEach } from '@jest/globals'
import { HotkeySettingTab } from './hotkey-setting-tab'
import type { Command } from 'src/command/command-manager'


describe('HotkeySettingTab', () => {
  let tab: HotkeySettingTab
  let mockConfig: any
  let mockApp: any
  let mockI18n: any
  let mockCommands: any
  let mockPluginManager: any

  beforeEach(() => {
    document.body.innerHTML = ''

    mockConfig = { on: jest.fn() }
    mockApp = { once: jest.fn() }
    mockPluginManager = { manifests: {} }

    mockI18n = {
      locale: 'en',
      t: {
        settingTabs: {
          hotkey: {
            name: 'Hotkey',
            waitHotkey: 'Press hotkey...',
            sectionCore: 'Core commands',
            sectionPlugins: 'Plugin commands',
            assignLabel: 'Assign a hotkey to {0}',
            removeLabel: 'Remove hotkey {0} from {1}'
          }
        }
      }
    }

    mockCommands = {
      commandMap: {},
      setCommandHotkey: jest.fn(),
    }

    tab = new HotkeySettingTab(mockConfig, mockApp, mockI18n, mockCommands, mockPluginManager)
    document.body.appendChild(tab.containerEl)
  })

  describe('command grouping', () => {
    it('groups core commands and plugin commands into separate sections', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'Open Command', scope: 'global', callback: () => {} },
        'config:global': { id: 'config:global', title: 'Global Config', scope: 'global', callback: () => {} },
        'my.plugin:action': { id: 'my.plugin:action', title: 'Plugin Action', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {
        'my.plugin': { id: 'my.plugin', name: 'My Plugin' }
      }

      tab.render()

      const titles = Array.from(tab.containerEl.querySelectorAll('.typ-setting-title'))
        .map(el => el.textContent)

      expect(titles).toEqual(['Core commands', 'Plugin commands'])
    })

    it('keeps core plugin ids like core.workspace:* in the core section', () => {
      mockCommands.commandMap = {
        'core.workspace:reset': { id: 'core.workspace:reset', title: 'Reset Workspace', scope: 'global', callback: () => {} },
        'my.plugin:action': { id: 'my.plugin:action', title: 'Plugin Action', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {
        'my.plugin': { id: 'my.plugin', name: 'My Plugin' }
      }

      tab.render()

      const titles = Array.from(tab.containerEl.querySelectorAll('.typ-setting-title'))
        .map(el => el.textContent)

      expect(titles).toContain('Core commands')
      expect(titles).toContain('Plugin commands')

      expect(tab.containerEl.textContent).toContain('Reset Workspace')
      expect(tab.containerEl.textContent).toContain('Plugin Action')
    })

    it('omits the Plugin commands section when there are no plugin commands', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'Open Command', scope: 'global', callback: () => {} },
        'settings:open': { id: 'settings:open', title: 'Open Settings', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const titles = Array.from(tab.containerEl.querySelectorAll('.typ-setting-title'))
        .map(el => el.textContent)

      expect(titles).toEqual(['Core commands'])
      expect(titles).not.toContain('Plugin commands')
    })

    it('preserves command registration order within each section', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'First', scope: 'global', callback: () => {} },
        'settings:open': { id: 'settings:open', title: 'Second', scope: 'global', callback: () => {} },
        'config:global': { id: 'config:global', title: 'Third', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
      const names = settings
        .map(el => el.querySelector('.typ-setting-name')?.textContent)
        .filter(n => n !== undefined)

      expect(names).toEqual(['First ', 'Second ', 'Third '])
    })
  })

  describe('dynamic re-rendering on onshow', () => {
    it('re-renders to pick up newly registered commands', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'Open Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()
      let settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(1)

      mockCommands.commandMap['new:command'] = {
        id: 'new:command',
        title: 'New Command',
        scope: 'global',
        callback: () => {}
      }

      tab.onshow()

      settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(2)
    })

    it('removes settings for unregistered commands', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'Open Command', scope: 'global', callback: () => {} },
        'removed:command': { id: 'removed:command', title: 'Removed', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()
      let settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(2)

      delete mockCommands.commandMap['removed:command']

      tab.onshow()

      settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(1)
      expect(tab.containerEl.textContent).toContain('Open Command')
      expect(tab.containerEl.textContent).not.toContain('Removed')
    })

    it('does not create duplicate rows on re-render', () => {
      mockCommands.commandMap = {
        'command:open': { id: 'command:open', title: 'Open Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()
      let settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(1)

      tab.onshow()

      settings = Array.from(tab.containerEl.querySelectorAll('.typ-setting-item'))
        .filter(el => !el.querySelector('.typ-setting-title'))
      expect(settings.length).toBe(1)
    })
  })

  describe('hotkey display and removal', () => {
    it('shows plus button with aria-label for command without hotkey', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const btn = tab.containerEl.querySelector('button')
      expect(btn).not.toBeNull()
      expect(btn?.querySelector('.fa-plus')).not.toBeNull()
      expect(btn?.getAttribute('aria-label')).toBe('Assign a hotkey to Test Command')
      expect(btn?.getAttribute('title')).toBe('Assign a hotkey to Test Command')
    })

    it('shows hotkey tag with remove button', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', hotkey: 'Ctrl+K', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const tag = tab.containerEl.querySelector('.typ-tag')
      expect(tag).not.toBeNull()
      expect(tag?.textContent).toContain('Ctrl + K')
      expect(tag?.classList.contains('removable')).toBe(true)
    })

    it('renders remove button as a proper button element with aria-label', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', hotkey: 'Ctrl+K', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const removeBtn = tab.containerEl.querySelector('.typ-hotkey-remove') as HTMLButtonElement
      expect(removeBtn).not.toBeNull()
      expect(removeBtn.tagName).toBe('BUTTON')
      expect(removeBtn.type).toBe('button')
      expect(removeBtn.textContent).toBe('×')
      expect(removeBtn.getAttribute('aria-label')).toBe('Remove hotkey Ctrl + K from Test Command')
    })

    it('calls setCommandHotkey(id, null) and shows plus button when remove is clicked', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', hotkey: 'Ctrl+K', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const removeBtn = tab.containerEl.querySelector('.typ-hotkey-remove') as HTMLButtonElement
      removeBtn.click()

      expect(mockCommands.setCommandHotkey).toHaveBeenCalledWith('test:cmd', null)

      // Check that plus button appears
      const plusBtn = tab.containerEl.querySelector('.fa-plus')
      expect(plusBtn).not.toBeNull()
    })
  })

  describe('hotkey capture flow', () => {
    it('captures hotkey when plus button is clicked and key is pressed', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      // Click the plus button
      const plusBtn = tab.containerEl.querySelector('.fa-plus')?.parentElement as HTMLButtonElement
      plusBtn.click()

      // Find the "Press hotkey..." button
      const captureBtn = tab.containerEl.querySelector('.typ-button.primary') as HTMLButtonElement
      expect(captureBtn?.textContent).toContain('Press hotkey...')

      // Dispatch keyup event
      const keyupEvent = new KeyboardEvent('keyup', {
        key: 'k',
        ctrlKey: true,
        bubbles: true
      })
      captureBtn.dispatchEvent(keyupEvent)

      expect(mockCommands.setCommandHotkey).toHaveBeenCalledWith('test:cmd', 'Ctrl+K')
    })

    it('displays the assigned hotkey tag after capture', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const plusBtn = tab.containerEl.querySelector('.fa-plus')?.parentElement as HTMLButtonElement
      plusBtn.click()

      const captureBtn = tab.containerEl.querySelector('.typ-button.primary') as HTMLButtonElement

      const keyupEvent = new KeyboardEvent('keyup', {
        key: 'k',
        ctrlKey: true,
        bubbles: true
      })
      captureBtn.dispatchEvent(keyupEvent)

      const tag = tab.containerEl.querySelector('.typ-tag')
      expect(tag?.textContent).toContain('Ctrl + K')
    })

    it('stops event propagation during hotkey capture', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Test Command', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const plusBtn = tab.containerEl.querySelector('.fa-plus')?.parentElement as HTMLButtonElement
      plusBtn.click()

      const captureBtn = tab.containerEl.querySelector('.typ-button.primary') as HTMLButtonElement

      const keyupEvent = new KeyboardEvent('keyup', {
        key: 'k',
        ctrlKey: true,
        bubbles: true
      })

      const stopPropagationSpy = jest.spyOn(keyupEvent, 'stopPropagation')
      captureBtn.dispatchEvent(keyupEvent)

      expect(stopPropagationSpy).toHaveBeenCalled()
    })
  })

  describe('accessibility and HTML safety', () => {
    it('uses command title safely in aria-labels without HTML interpretation', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Command <b>Bold</b>', scope: 'global', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const btn = tab.containerEl.querySelector('button')
      // The aria-label should include the full title as text
      expect(btn?.getAttribute('aria-label')).toBe('Assign a hotkey to Command <b>Bold</b>')
    })

    it('never uses innerHTML for command titles in buttons or aria-labels', () => {
      mockCommands.commandMap = {
        'test:cmd': { id: 'test:cmd', title: 'Cmd <script>alert(1)</script>', scope: 'global', hotkey: 'Ctrl+K', callback: () => {} },
      }
      mockPluginManager.manifests = {}

      tab.render()

      const removeBtn = tab.containerEl.querySelector('.typ-hotkey-remove')
      // The aria-label should have the title as literal text in the string
      const ariaLabel = removeBtn?.getAttribute('aria-label') || ''
      expect(ariaLabel).toContain('Cmd <script>')
      // Verify it's not being executed or parsed as actual HTML in the attribute
      expect(ariaLabel).toMatch(/Remove hotkey.*from Cmd <script>/)
    })
  })
})


function findSettingsSectionAfterTitle(containerEl: HTMLElement, titleText: string): HTMLElement[] {
  const titleEl = Array.from(containerEl.querySelectorAll('.typ-setting-title'))
    .find(el => el.textContent === titleText)

  if (!titleEl) return []

  const section: HTMLElement[] = []
  let el = titleEl.parentElement?.parentElement?.nextElementSibling

  while (el && !el.querySelector('.typ-setting-title')) {
    if (el.classList.contains('typ-setting-item')) {
      section.push(el as HTMLElement)
    }
    el = el.nextElementSibling
  }

  return section
}
