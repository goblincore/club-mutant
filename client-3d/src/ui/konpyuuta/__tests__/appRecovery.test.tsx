import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { AppErrorBoundary } from '../../../../../packages/konpyuuta/src/components/AppErrorBoundary'

let root: ReactTestRenderer
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => { act(() => root?.unmount()); vi.restoreAllMocks() })

function UnaffectedApp() {
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(count + 1)}>Other app: {count}</button>
}

describe('App window recovery', () => {
  it('isolates a render failure and retries without resetting another app', () => {
    let broken = false
    function Guestbook() {
      if (broken) throw new Error('Guestbook render failed')
      return <p>Guestbook ready</p>
    }
    const view = () => <>
      <UnaffectedApp />
      <AppErrorBoundary appName="Guestbook" onClose={vi.fn()}><Guestbook /></AppErrorBoundary>
    </>
    act(() => { root = create(view()) })
    act(() => root.root.findByType('button').props.onClick())
    broken = true
    act(() => root.update(view()))
    expect(root.root.findByProps({ role: 'alert' }).findAllByType('p')[0].children).toEqual(['Guestbook', ' ran into a problem.'])
    expect(root.root.findAllByType('button')[0].children).toEqual(['Other app: ', '1'])

    broken = false
    act(() => root.root.findAllByType('button').find((button) => button.children[0] === 'Retry')!.props.onClick())
    expect(root.root.findAllByProps({ role: 'alert' })).toHaveLength(0)
    expect(root.root.findByType('p').children).toEqual(['Guestbook ready'])
    expect(root.root.findByType('button').children).toEqual(['Other app: ', '1'])
  })

  it('keeps a repeat failure contained and lets the user close the window', () => {
    const close = vi.fn()
    function BrokenApp(): never { throw new Error('Still broken') }
    act(() => { root = create(<><UnaffectedApp /><AppErrorBoundary appName="Guestbook" onClose={close}><BrokenApp /></AppErrorBoundary></>) })
    act(() => root.root.findAllByType('button').find((button) => button.children[0] === 'Retry')!.props.onClick())
    expect(root.root.findAllByProps({ role: 'alert' })).toHaveLength(1)
    act(() => root.root.findAllByType('button').find((button) => button.children[0] === 'Close window')!.props.onClick())
    expect(close).toHaveBeenCalledOnce()
    expect(root.root.findAllByType('button')[0].children).toEqual(['Other app: ', '0'])
  })
})
