import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useVaultStore } from './vault'

describe('useVaultStore', () => {
  it('initializes with empty projects and tasks', () => {
    setActivePinia(createPinia())
    const store = useVaultStore()
    expect(store.projects).toEqual([])
    expect(store.tasks).toEqual([])
    expect(store.activeProjectId).toBeNull()
  })
})
