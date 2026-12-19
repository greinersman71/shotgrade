import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from './db'

describe('normalizeSettings', () => {
  it('maps retired miss modes onto the single switch', () => {
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, missMode: 'required' }).missMode).toBe('prompt')
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, missMode: 'off' }).missMode).toBe('optional')
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, missMode: 'prompt' }).missMode).toBe('prompt')
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, missMode: 'optional' }).missMode).toBe('optional')
  })
})
