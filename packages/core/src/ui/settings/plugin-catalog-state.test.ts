import 'src/setup-test-env'
import { describe, it, expect, jest } from '@jest/globals'
import { PluginCatalogState } from './plugin-catalog-state'


function manifest(id: string, version: string) {
  return { id, name: id, version, description: '', author: '', repo: '' } as any
}

function setup(options: {
  list?: any[]
  stats?: Record<string, any>
  fail?: boolean
} = {}) {
  const marketplace = {
    pluginList: [] as any[],
    pluginStats: {} as Record<string, any>,
    get isLoaded() { return !!this.pluginList.length },
    getPlugin(id: string) { return this.pluginList.find((p: any) => p.id === id) },
    loadCommunityPlugins: jest.fn(async () => {
      if (options.fail) throw new Error('network')
      marketplace.pluginList = options.list ?? []
      marketplace.pluginStats = options.stats ?? {}
    }),
  }
  const plugins = {
    marketplace,
    manifests: {
      'a': manifest('a', '1.0.0'),
      'b': manifest('b', '2.0.0'),
      'local': manifest('local', '0.1.0'),
    } as Record<string, any>,
  }
  const state = new PluginCatalogState(plugins as any)
  return { state, plugins, marketplace }
}

const catalog = [
  { id: 'a', name: 'A', newestVersion: '1.1.0' },
  { id: 'b', name: 'B', newestVersion: '2.0.0' },
]
const stats = { a: { downloads: 1, updated: 1, size: 1, '1.1.0': 1 }, b: { downloads: 1, updated: 1, size: 1, '2.0.0': 1 } }


describe('PluginCatalogState', () => {

  it('reports unknown updates before loading', () => {
    const { state } = setup({ list: catalog, stats })
    expect(state.status).toBe('idle')
    expect(state.pendingUpdates()).toBeUndefined()
  })

  it('derives pending updates from the catalog without mutating it', async () => {
    const { state, marketplace } = setup({ list: catalog, stats })
    await state.load()
    expect(state.status).toBe('ready')
    expect(state.pendingUpdates()!.map(m => m.id)).toEqual(['a'])
    expect(state.availableUpdate(manifest('a', '1.0.0'))).toBe('1.1.0')
    expect(state.availableUpdate(manifest('b', '2.0.0'))).toBeUndefined()
    expect(marketplace.pluginList).toEqual(catalog)
  })

  it('keeps local-only plugins out of the catalog lookups', async () => {
    const { state } = setup({ list: catalog, stats })
    await state.load()
    expect(state.infoFor('local')).toBeUndefined()
    expect(state.availableUpdate(manifest('local', '0.1.0'))).toBeUndefined()
  })

  it('treats an empty catalog as a failed load, not zero updates', async () => {
    const { state } = setup({ list: [], stats })
    await state.load()
    expect(state.status).toBe('error')
    expect(state.pendingUpdates()).toBeUndefined()
  })

  it('treats a rejected load as failed', async () => {
    const { state } = setup({ fail: true })
    await state.load()
    expect(state.status).toBe('error')
    expect(state.pendingUpdates()).toBeUndefined()
  })

  it('treats missing statistics as unknown updates', async () => {
    const { state } = setup({ list: catalog, stats: {} })
    await state.load()
    expect(state.status).toBe('ready')
    expect(state.hasStats).toBe(false)
    expect(state.pendingUpdates()).toBeUndefined()
    expect(state.infoFor('a')).toBeDefined()
  })

  it('shares one in-flight request and skips reloading unless forced', async () => {
    const { state, marketplace } = setup({ list: catalog, stats })
    await Promise.all([state.load(), state.load()])
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)

    await state.load()
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(1)

    await state.load(true)
    expect(marketplace.loadCommunityPlugins).toHaveBeenCalledTimes(2)
  })

  it('emits change for loading, completion and notify()', async () => {
    const { state } = setup({ list: catalog, stats })
    const statuses: string[] = []
    state.on('change', () => statuses.push(state.status))
    await state.load()
    state.notify()
    expect(statuses).toEqual(['loading', 'ready', 'ready'])
  })

  it('recomputes after the installed version changes', async () => {
    const { state, plugins } = setup({ list: catalog, stats })
    await state.load()
    plugins.manifests.a = manifest('a', '1.1.0')
    expect(state.pendingUpdates()).toEqual([])
  })
})
