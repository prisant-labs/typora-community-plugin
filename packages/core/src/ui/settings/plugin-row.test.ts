import 'src/setup-test-env'
import { describe, it, expect } from '@jest/globals'
import { createPluginRow, reconcileRows, type RowCache } from './plugin-row'


function row(id: string, label = id) {
  const button = document.createElement('button')
  button.dataset.focusKey = 'action'
  button.textContent = label
  return createPluginRow({ id, name: id, actions: [button] }).el
}

function specs(items: Array<[string, string]>) {
  return items.map(([key, signature]) => ({ key, signature, render: () => row(key, signature) }))
}

describe('reconcileRows()', () => {

  function setup() {
    const container = document.createElement('div')
    document.body.replaceChildren(container)
    const cache: RowCache = new Map()
    reconcileRows(container, specs([['a', '1'], ['b', '1'], ['c', '1']]), cache)
    return { container, cache }
  }

  const ids = (container: HTMLElement) =>
    Array.from(container.children).map(el => (el as HTMLElement).dataset.id)

  it('keeps unchanged rows as the same DOM nodes', () => {
    const { container, cache } = setup()
    const [a, b, c] = Array.from(container.children)
    reconcileRows(container, specs([['a', '1'], ['b', '2'], ['c', '1']]), cache)

    expect(ids(container)).toEqual(['a', 'b', 'c'])
    expect(container.children[0]).toBe(a)
    expect(container.children[1]).not.toBe(b)
    expect(container.children[2]).toBe(c)
  })

  it('moves focus to the same control of a replaced row', () => {
    const { container, cache } = setup()
    container.children[1].querySelector('button')!.focus()

    reconcileRows(container, specs([['a', '1'], ['b', '2'], ['c', '1']]), cache)

    expect(document.activeElement).toBe(container.children[1].querySelector('button'))
    expect(document.activeElement!.textContent).toBe('2')
  })

  it('moves focus to a neighbouring row when the focused row is removed', () => {
    const { container, cache } = setup()
    container.children[1].querySelector('button')!.focus()

    reconcileRows(container, specs([['a', '1'], ['c', '1']]), cache)

    expect(ids(container)).toEqual(['a', 'c'])
    expect(document.activeElement).toBe(container.children[1])
  })

  it('does not steal focus that is outside the list', () => {
    const { container, cache } = setup()
    const outside = document.createElement('input')
    document.body.append(outside)
    outside.focus()

    reconcileRows(container, specs([['a', '2'], ['b', '2']]), cache)

    expect(document.activeElement).toBe(outside)
  })

  it('adds new rows in order', () => {
    const { container, cache } = setup()
    reconcileRows(container, specs([['a', '1'], ['ab', '1'], ['b', '1'], ['c', '1'], ['d', '1']]), cache)
    expect(ids(container)).toEqual(['a', 'ab', 'b', 'c', 'd'])
  })
})
