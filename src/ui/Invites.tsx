import { useCallback, useEffect, useState } from 'react'
import { addInvite, inviteMessage, isEmail, listMembers, removeInvite, type Member } from '../data/cloud'
import { TopBar } from './NewRound'
import { fmtDate } from './format'
import type { View } from '../App'

const appUrl = () => `${location.origin}${location.pathname}`

/** Admin-only: invite golfers by email, share the invite, see who has joined. */
export function Invites({ go }: { go: (v: View) => void }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setMembers(await listMembers())
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try {
      await f()
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const joined = members?.filter((m) => m.signed_up_at) ?? []
  const pending = members?.filter((m) => !m.signed_up_at) ?? []

  return (
    <div className="page">
      <TopBar title="Invite Golfers" onBack={() => go({ name: 'settings' })} />
      <p className="muted small">
        Only emails on this list can create an account. Each golfer sees only their own rounds.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const who = email.trim()
          run(async () => {
            await addInvite(who, note)
            setSent(who)
            setEmail('')
            setNote('')
          })
        }}
      >
        <label className="field">
          Email
          <input
            type="email"
            inputMode="email"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          Note (optional, only you see it)
          <input value={note} placeholder="e.g. Saturday group" onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn primary wide" type="submit" disabled={busy || !isEmail(email)}>
          Add invite
        </button>
      </form>
      {err && <p className="error small">{err}</p>}

      {sent && <InviteShare email={sent} onDone={() => setSent(null)} />}

      <h2>Waiting to Sign Up ({pending.length})</h2>
      {members && pending.length === 0 && <p className="muted small">No open invites.</p>}
      {pending.map((m) => (
        <div key={m.email} className="card">
          <div className="card-title">{m.email}</div>
          <div className="muted small">
            Invited {fmtDate(m.invited_at.slice(0, 10))}
            {m.note ? ` · ${m.note}` : ''}
          </div>
          {removing === m.email ? (
            <div className="row-between">
              <button className="btn" onClick={() => setRemoving(null)}>
                Keep
              </button>
              <button
                className="btn danger-solid"
                disabled={busy}
                onClick={() => run(async () => {
                  await removeInvite(m.email)
                  setRemoving(null)
                })}
              >
                Remove invite
              </button>
            </div>
          ) : (
            <div className="row-between">
              <button className="link" onClick={() => setSent(m.email)}>
                Send invite again
              </button>
              <button className="link danger" onClick={() => setRemoving(m.email)}>
                Remove
              </button>
            </div>
          )}
        </div>
      ))}

      <h2>Signed Up ({joined.length})</h2>
      {joined.map((m) => (
        <div key={m.email} className="card">
          <div className="row-between">
            <div className="card-title">{m.display_name ?? m.email}</div>
            {m.is_admin && <span className="muted small">Admin</span>}
          </div>
          {m.display_name && <div className="muted small">{m.email}</div>}
          <div className="muted small">
            Joined {fmtDate(m.signed_up_at!.slice(0, 10))} · {m.rounds} {m.rounds === 1 ? 'round' : 'rounds'}
            {m.last_synced_at ? ` · last synced ${fmtDate(m.last_synced_at.slice(0, 10))}` : ''}
          </div>
        </div>
      ))}
      {!members && !err && <p className="muted">Loading…</p>}
    </div>
  )
}

/** The invite text, ready to send by Messages or email, or copy. */
function InviteShare({ email, onDone }: { email: string; onDone: () => void }) {
  const text = inviteMessage(email, appUrl())
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator.share === 'function'
  return (
    <div className="card confirm-ok">
      <div className="card-title">{email} is invited. Now send them this:</div>
      <pre className="invite-text small">{text}</pre>
      <div className="row-between">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard?.writeText(text)
            setCopied(true)
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        {canShare && (
          <button
            className="btn primary"
            onClick={() => navigator.share({ title: 'ShotGrade invite', text }).catch(() => {})}
          >
            Share…
          </button>
        )}
        <button className="btn" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}
