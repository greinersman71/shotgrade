import { describe, expect, it } from 'vitest'
import { friendlyAuthError, isValidCode, normalizeEmail } from './cloud'

describe('sign-in helpers', () => {
  it('accepts only digit codes of 6 to 10 digits', () => {
    expect(isValidCode('123456')).toBe(true)
    expect(isValidCode(' 12345678 ')).toBe(true)
    expect(isValidCode('12345')).toBe(false)
    expect(isValidCode('12a456')).toBe(false)
  })
  it('normalizes emails the same way the allowlist stores them', () => {
    expect(normalizeEmail('  Gary@Example.COM ')).toBe('gary@example.com')
  })
  it('passes the invite-only message through and explains expired codes', () => {
    const invite = 'ShotGrade is invite-only. Ask the person who invited you to add this email.'
    expect(friendlyAuthError(invite)).toBe(invite)
    expect(friendlyAuthError('Token has expired or is invalid')).toMatch(/expired/)
  })
})

import { inviteMessage, isEmail } from './cloud'

describe('invites', () => {
  it('checks email shape', () => {
    expect(isEmail('buddy@example.com')).toBe(true)
    expect(isEmail('buddy@example')).toBe(false)
    expect(isEmail('not an email')).toBe(false)
  })
  it('writes an invite with the link and the exact sign-in email', () => {
    const m = inviteMessage(' Buddy@Example.com ', 'https://greinersman71.github.io/shotgrade/')
    expect(m).toContain('https://greinersman71.github.io/shotgrade/')
    expect(m).toContain('sign in with buddy@example.com')
    expect(m).toContain('Spam')
    expect(m).toContain('https://greinersman71.github.io/shotgrade/#/how-to')
  })
})
