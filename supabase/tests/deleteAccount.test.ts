import { describe, expect, it, vi } from 'vitest'
import { AdminError, handle, type Deps } from '../functions/delete-account/index.ts'

function setup(prepare: Deps['prepare'] = async () => 'u1') {
  const calls: string[] = []
  const deps: Deps = {
    prepare: vi.fn(async () => {
      calls.push('prepare')
      return prepare()
    }),
    deleteUser: vi.fn(async () => void calls.push('delete')),
  }
  return { deps, calls }
}

describe('delete-account function', () => {
  it('clears the allowlist entry first, then deletes the signed-in golfer', async () => {
    const { deps, calls } = setup()
    expect(await handle({ confirm: 'delete' }, deps)).toEqual({ status: 200, body: { deleted: true } })
    expect(calls).toEqual(['prepare', 'delete'])
    expect(deps.deleteUser).toHaveBeenCalledWith('u1')
  })

  it('needs the confirm word, so a stray call deletes nothing', async () => {
    const { deps } = setup()
    expect((await handle({}, deps)).status).toBe(400)
    expect((await handle(null, deps)).status).toBe(400)
    expect(deps.prepare).not.toHaveBeenCalled()
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('refuses admins and deletes nothing', async () => {
    const { deps } = setup(async () => {
      throw new AdminError('admin')
    })
    expect(await handle({ confirm: 'delete' }, deps)).toEqual({ status: 403, body: { error: 'admin' } })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('stops before deleting when the database step fails', async () => {
    const { deps } = setup(async () => {
      throw new Error('boom')
    })
    await expect(handle({ confirm: 'delete' }, deps)).rejects.toThrow('boom')
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })
})
