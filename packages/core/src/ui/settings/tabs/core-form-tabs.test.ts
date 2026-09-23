import 'src/setup-test-env'
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import fs from 'src/io/fs/filesystem'
import { FileLinkSettingTab, DEFAULT_FILE_LINK_SETTINGS } from './file-link-setting-tab'
import { AppearanceSettingTab, DEFAULT_APPEARANCE_SETTINGS } from './appearance-setting-tab'
import { InternalPluginsManagerSettingTab } from './internal-plugin-manager-setting-tab'
import { AboutTab } from './about-tab'
import { WorkspaceSettingTab, DEFAULT_WORKSPACE_SETTINGS } from '../tabs-plugin/workspace'


const nodeFs = reqnode('fs')
const nodePath = reqnode('path')
const en = JSON.parse(nodeFs.readFileSync(nodePath.join(process.cwd(), 'src/locales/lang.en.json'), 'utf8'))

declare function reqnode(id: string): any

function fakeI18n() {
  return { locale: 'en', t: en } as any
}

function fakeSettings(initial: Record<string, any>) {
  const store = { ...initial }
  return {
    store,
    get: jest.fn((key: string) => store[key]),
    set: jest.fn((key: string, value: any) => { store[key] = value }),
    setDefault: jest.fn((defaults: Record<string, any>) => {
      for (const key of Object.keys(defaults)) if (!(key in store)) store[key] = defaults[key]
    }),
    onChange: jest.fn(() => () => { }),
  }
}

function fakeConfig() {
  const listeners: Array<() => void> = []
  return {
    isUsingGlobalConfig: true,
    on: jest.fn((event: string, fn: () => void) => { if (event === 'switch') listeners.push(fn) }),
    switch: () => listeners.forEach(fn => fn()),
  }
}

const checkboxes = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))

const titles = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('.typ-setting-title')).map(t => t.textContent)

const names = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('.typ-setting-name')).map(n => n.textContent!.trim())

/**
 * Checkbox rows keep the checkbox in the prefix control slot and are labelled
 * by the row name.
 */
function expectLabelledToggle(checkbox: HTMLInputElement, name: string) {
  const row = checkbox.closest('.typ-setting-item')!
  expect(checkbox.parentElement!.classList.contains('prefix')).toBe(true)
  const labelId = checkbox.getAttribute('aria-labelledby')!
  expect(labelId).toBeTruthy()
  expect(row.querySelector(`#${labelId}`)!.textContent!.trim()).toBe(name)
}


describe('File & Link settings', () => {
  const t = en.settingTabs.fileLink

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  function setup(values = DEFAULT_FILE_LINK_SETTINGS) {
    const config = fakeConfig()
    const settings = fakeSettings(values)
    const tab = new FileLinkSettingTab(config as any, settings as any, fakeI18n())
    return { tab, config, settings }
  }

  it('renders the two sections with four toggles and the ignored-folder text', () => {
    const { tab } = setup()
    expect(titles(tab.containerEl)).toEqual([t.link, t.quickOpen])
    expect(names(tab.containerEl)).toEqual([
      t.openLinkInCurrentWin, t.mdLinkWithoutExtension, t.quickOpenInCurrentWin, t.ignoreFileGlob,
    ])
    expect(checkboxes(tab.containerEl).map(c => c.checked)).toEqual([true, false, true, true])
    expect(tab.containerEl.querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('.git')
  })

  it('writes the same setting keys', () => {
    const { tab, settings } = setup()
    const keys = ['openLinkInCurrentWin', 'mdLinkWithoutExtension', 'quickOpenInCurrentWin', 'ignoreFile']
    checkboxes(tab.containerEl).forEach((checkbox, i) => {
      checkbox.click()
      expect(settings.set).toHaveBeenLastCalledWith(keys[i], checkbox.checked)
    })
  })

  it('writes the ignored folders after the existing debounce', () => {
    const { tab, settings } = setup()
    const input = tab.containerEl.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = '.git,node_modules'
    input.dispatchEvent(new Event('change'))
    expect(settings.set).not.toHaveBeenCalledWith('ignoreFileGlob', expect.anything())
    jest.advanceTimersByTime(1000)
    expect(settings.set).toHaveBeenCalledWith('ignoreFileGlob', '.git,node_modules')
  })

  it('labels toggles and the text input by their row name', () => {
    const { tab } = setup()
    checkboxes(tab.containerEl).forEach((checkbox, i) =>
      expectLabelledToggle(checkbox, names(tab.containerEl)[i]))
    const input = tab.containerEl.querySelector<HTMLInputElement>('input[type="text"]')!
    expect(input.getAttribute('aria-labelledby')).toBeTruthy()
    expect(input.getAttribute('aria-describedby')).toBeTruthy()
  })

  it('re-renders current values once when the config switches', () => {
    const { tab, config, settings } = setup()
    settings.store.mdLinkWithoutExtension = true
    config.switch()
    expect(checkboxes(tab.containerEl)).toHaveLength(4)
    expect(checkboxes(tab.containerEl)[1].checked).toBe(true)
  })
})


describe('Appearance settings', () => {
  const t = en.settingTabs.appearance

  it('renders three sections with five toggles bound to the same keys', () => {
    const config = fakeConfig()
    const settings = fakeSettings({ ...DEFAULT_APPEARANCE_SETTINGS })
    const tab = new AppearanceSettingTab(config as any, settings as any, fakeI18n())

    expect(titles(tab.containerEl)).toEqual([t.fileExplorer, t.search, t.advanced])
    expect(checkboxes(tab.containerEl).map(c => c.checked)).toEqual([false, false, false, false, true])

    const keys = ['showNotSupportedFile', 'keepSearchResult', 'showSearchResultFullPath', 'advancedSearchMode', 'showRibbon']
    checkboxes(tab.containerEl).forEach((checkbox, i) => {
      checkbox.click()
      expect(settings.set).toHaveBeenLastCalledWith(keys[i], checkbox.checked)
      expectLabelledToggle(checkbox, names(tab.containerEl)[i])
    })
  })
})


describe('Core Plugins manager', () => {
  it('lists internal plugins by name and toggles them', () => {
    jest.useFakeTimers()
    const plugins = {
      manifests: {
        'core.workspace': { id: 'core.workspace', name: 'Workspace', description: 'Split & tabs.' },
        'core.metadata': { id: 'core.metadata', name: 'Metadata (beta)', description: 'Index metadata.' },
      },
      enabledPlugins: { 'core.workspace': true } as Record<string, boolean>,
      enablePlugin: jest.fn(),
      disablePlugin: jest.fn(),
    }
    const tab = new InternalPluginsManagerSettingTab(fakeConfig() as any, plugins as any, fakeI18n())
    tab.onshow()

    expect(names(tab.containerEl)).toEqual(['Metadata (beta)', 'Workspace'])
    const [metadata, workspace] = checkboxes(tab.containerEl)
    expect(metadata.checked).toBe(false)
    expect(workspace.checked).toBe(true)

    metadata.click()
    expect(plugins.enablePlugin).toHaveBeenCalledWith('core.metadata')
    workspace.click()
    expect(plugins.disablePlugin).toHaveBeenCalledWith('core.workspace')

    tab.onshow()
    expect(checkboxes(tab.containerEl)).toHaveLength(2)
    jest.useRealTimers()
  })
})


describe('Workspace settings', () => {
  const t = en.internalPlugins.workspace.settings

  it('renders the three current toggles', () => {
    const settings = fakeSettings({ ...DEFAULT_WORKSPACE_SETTINGS })
    const tab = new WorkspaceSettingTab(settings as any, fakeI18n())
    tab.onshow()

    expect(names(tab.containerEl)).toEqual([t.hideExtensionInFileTab, t.useBlankNewTab, t.useAutoSwap])
    expect(checkboxes(tab.containerEl).map(c => c.checked)).toEqual([false, false, true])

    const keys = ['hideExtensionInFileTab', 'useBlankNewTab', 'useAutoSwap']
    checkboxes(tab.containerEl).forEach((checkbox, i) => {
      checkbox.click()
      expect(settings.set).toHaveBeenLastCalledWith(keys[i], checkbox.checked)
    })
    // `rightSplitWidth` is stored by the workspace, not exposed on this page.
    expect(settings.set).not.toHaveBeenCalledWith('rightSplitWidth', expect.anything())
  })
})


describe('About', () => {
  const t = en.settingTabs.about

  // About uses jQuery chaining with HTML strings (`$(el).append(...).on(...)`),
  // which the shared test shim does not support.
  const originalJquery = (globalThis as any).$
  beforeEach(() => {
    (globalThis as any).$ = (target: any) => {
      const el: Element = typeof target === 'string' ? originalJquery(target).get(0) : target
      const api: any = {
        get: (i: number) => (i === 0 ? el : undefined),
        append: (...items: any[]) => {
          for (const item of items) {
            if (typeof item === 'string') el.insertAdjacentHTML('beforeend', item)
            else if (item) el.append(item.get ? item.get(0) : item)
          }
          return api
        },
        on: (event: string, fn: any) => { el.addEventListener(event, fn); return api },
        val: () => (el as HTMLInputElement).value,
      }
      return api
    }
  })
  afterEach(() => { (globalThis as any).$ = originalJquery })

  function setup() {
    jest.spyOn(fs, 'list').mockResolvedValue(['lang.de.json', 'lang.en.json', 'lang.zh-cn.json'])
    const github = { getReleaseInfo: jest.fn(async () => ({ tag_name: '0.0.1' })), getFileText: jest.fn() }
    const settings = fakeSettings({})
    const tab = new AboutTab(fakeConfig() as any, { error: jest.fn() } as any, settings as any, fakeI18n(), github as any, {} as any)
    return { tab, github, settings }
  }

  afterEach(() => jest.restoreAllMocks())

  it('does not render its own page title (the modal renders it)', () => {
    const { tab } = setup()
    expect(titles(tab.containerEl)).toEqual([])
    expect(tab.containerEl.querySelector('h1, h2')).toBeNull()
  })

  it('keeps project info, Changelog, manual Update and Language', async () => {
    const { tab, settings } = setup()
    expect(names(tab.containerEl)).toEqual(['Typora Community Plugin', t.lang])

    const buttons = Array.from(tab.containerEl.querySelectorAll('button')).map(b => b.textContent!.trim())
    expect(buttons).toEqual([t.changelogView, t.buttonUpdate])

    await new Promise(r => setTimeout(r))
    const select = tab.containerEl.querySelector('select')!
    expect(Array.from(select.options).map(o => o.value)).toEqual(['de', 'en', 'zh-cn'])
    expect(select.value).toBe('en')
    expect(settings.store.displayLang).toBe('en')
  })

  it('hides the debug download URL outside development/debug builds', () => {
    const { tab } = setup()
    expect(names(tab.containerEl)).not.toContain(t.debugDownloadUrl)
  })

  it('checks for a core update only when Update is clicked', () => {
    const { tab, github } = setup()
    expect(github.getReleaseInfo).not.toHaveBeenCalled()
    const update = Array.from(tab.containerEl.querySelectorAll('button'))
      .find(b => b.textContent!.trim() === t.buttonUpdate)!
    update.click()
    expect(github.getReleaseInfo).toHaveBeenCalledTimes(1)
  })
})
