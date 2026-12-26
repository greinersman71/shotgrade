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

import { inviteMessage, isEmail, searchMembers, type Member } from './cloud'

describe('invites', () => {
  it('checks email shape', () => {
    expect(isEmail('buddy@example.com')).toBe(true)
    expect(isEmail('buddy@example')).toBe(false)
    expect(isEmail('not an email')).toBe(false)
  })
  it('writes an invite with the link and the exact sign-in email', () => {
    const m = inviteMessage(' Buddy@Example.com ', 'https://greinersman71.github.io/shotgrade/')
    expect(m).toContain('https://greinersman71.github.io/shotgrade/')
    expect(m).toContain('tap Sign In, and use buddy@example.com')
    expect(m).toContain('Spam')
    expect(m).toContain('Read the How-To Guide: https://greinersman71.github.io/shotgrade/#/how-to')
  })
})

import { emailInvite, inviteEmailError } from './cloud'

describe('searchMembers', () => {
  const member = (email: string, display_name: string | null, note: string | null = null): Member => ({
    email, display_name, note, is_admin: false, invited_at: '2026-12-26T00:00:00Z', signed_up_at: null, rounds: 0, last_synced_at: null,
  })
  const all = [member('mike@example.com', 'Mike'), member('tom@example.com', null, 'Saturday group'), member('chris@example.com', 'Chris B')]
  const found = (q: string) => searchMembers(all, q).map((m) => m.email)
  it('finds golfers by name, email or note, whatever the case', () => {
    expect(found('MIK')).toEqual(['mike@example.com'])
    expect(found('saturday')).toEqual(['tom@example.com'])
    expect(found('b chris')).toEqual(['chris@example.com'])
    expect(found('example.com')).toHaveLength(3)
    expect(found('nobody')).toEqual([])
  })
  it('lists everyone when nothing is typed', () => {
    expect(found('  ')).toHaveLength(3)
  })
})

describe('emailed invites', () => {
  it('sends the normalized email and note to the function', async () => {
    const calls: unknown[] = []
    await emailInvite(' Buddy@Example.com ', ' Saturday ', async (b) => {
      calls.push(b)
      return { status: 200, body: {} }
    })
    expect(calls).toEqual([{ action: 'invite', email: 'buddy@example.com', note: 'Saturday' }])
  })
  it('points to the text invite when the email cannot go', async () => {
    await expect(emailInvite('b@example.com', '', async () => ({ status: 502, body: { error: 'email_failed' } }))).rejects.toThrow(/by text/)
    expect(inviteEmailError(429, 'rate_limited')).toMatch(/by text/)
    expect(inviteEmailError(404)).toMatch(/Send It Myself/)
    expect(inviteEmailError(409, 'already_member')).toMatch(/already signed up/)
    expect(inviteEmailError(500, 'server', 'permission denied for table profiles')).toContain('permission denied for table profiles')
  })
})

import { deleteAccount } from './cloud'

describe('deleteAccount', () => {
  it('asks the function to delete, with the confirm word', async () => {
    let sent: unknown = null
    await deleteAccount(async (body) => {
      sent = body
      return { status: 200, body: {} }
    })
    expect(sent).toEqual({ confirm: 'delete' })
  })

  it('explains why it could not delete', async () => {
    await expect(deleteAccount(async () => ({ status: 403, body: { error: 'admin' } }))).rejects.toThrow(/Admins can't delete/)
    await expect(deleteAccount(async () => ({ status: 0, body: {} }))).rejects.toThrow(/No connection/)
    await expect(deleteAccount(async () => ({ status: 404, body: {} }))).rejects.toThrow(/isn't set up yet/)
  })
})
