import { describe, expect, it, vi } from 'vitest'
import { MIDIManager } from './MIDIManager'

describe('MIDIManager hotplug & cleanup', () => {
  it('notifies stateChange listeners and clears handlers on disconnect/close', () => {
    const manager = new MIDIManager()

    const mockPort = {
      id: 'midi-1',
      name: 'Test Piano',
      manufacturer: 'TestCorp',
      type: 'input',
      state: 'connected',
      onmidimessage: vi.fn(),
    } as unknown as MIDIInput

    const inputsMap = new Map<string, MIDIInput>([[mockPort.id, mockPort]])
    const mockAccess = {
      inputs: inputsMap,
      onstatechange: null,
    } as unknown as MIDIAccess

    // Attach mock access via private field setup for deterministic unit testing
    ;(manager as unknown as { access: MIDIAccess; setupEventListeners: () => void }).access =
      mockAccess
    ;(manager as unknown as { setupEventListeners: () => void }).setupEventListeners()

    const onStateChange = vi.fn()
    const unsubscribe = manager.onStateChange(onStateChange)

    // Simulate hotplug connect
    mockAccess.onstatechange?.({ port: mockPort } as unknown as MIDIConnectionEvent)
    expect(onStateChange).toHaveBeenCalledTimes(1)
    expect(onStateChange).toHaveBeenLastCalledWith([mockPort])

    // Simulate disconnect: onmidimessage must be cleared
    const disconnectedPort = { ...mockPort, state: 'disconnected' } as MIDIInput
    inputsMap.set(mockPort.id, disconnectedPort)
    mockAccess.onstatechange?.({ port: disconnectedPort } as unknown as MIDIConnectionEvent)
    expect(disconnectedPort.onmidimessage).toBeNull()
    expect(onStateChange).toHaveBeenCalledTimes(2)

    unsubscribe()
    mockAccess.onstatechange?.({ port: mockPort } as unknown as MIDIConnectionEvent)
    expect(onStateChange).toHaveBeenCalledTimes(2)

    manager.close()
    expect(mockAccess.onstatechange).toBeNull()
  })
})
