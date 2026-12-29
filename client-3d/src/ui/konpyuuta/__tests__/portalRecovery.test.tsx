import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { usePanelStore } from '../../../stores/panelStore'

const fixture = vi.hoisted(() => ({ broken: true }))
vi.mock('../KonpyuuTAShell', () => ({ KonpyuuTAShell: () => {
  if (fixture.broken) throw new Error('Shell failed')
  return <p>Desktop ready</p>
} }))
import { KonpyuuTALauncher } from '../KonpyuuTALauncher'

let root: ReactTestRenderer
beforeEach(() => {
  fixture.broken = true
  usePanelStore.setState({ osActive: true })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { act(() => root?.unmount()); usePanelStore.setState({ osActive: false }); vi.restoreAllMocks() })

describe('Desktop shell recovery', () => {
  it('retries the shell when Retry is clicked', async () => {
    await act(async () => { root = create(<KonpyuuTALauncher />) })
    expect(root.root.findByProps({ role: 'alert' }).children[0]).toContain('NEETscape could not load')
    fixture.broken = false
    await act(async () => root.root.findAllByType('button').find((button) => button.children[0] === 'Retry')!.props.onClick())
    expect(root.root.findByType('p').children).toEqual(['Desktop ready'])
  })

  it('clears a previous shell failure when returning to the club and reopening', async () => {
    await act(async () => { root = create(<KonpyuuTALauncher />) })
    act(() => root.root.findAllByType('button').find((button) => button.children[0] === 'Return to club')!.props.onClick())
    expect(root.toJSON()).toBeNull()
    fixture.broken = false
    await act(async () => usePanelStore.getState().setOsActive(true))
    expect(root.root.findByType('p').children).toEqual(['Desktop ready'])
  })
})
