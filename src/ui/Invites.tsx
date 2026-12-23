import { useCallback, useEffect, useState } from 'react'
import { addInvite, emailInvite, InviteEmailError, inviteMessage, isEmail, listMembers, removeInvite, type Member } from '../data/cloud'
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
  /** The text invite to show (sent by the admin themselves). */
  const [sent, setSent] = useState<string | null>(null)
  /** The golfer whose Invite email just went out. */
  const [emailed, setEmailed] = useState<string | null>(null)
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
      await load()
    } finally {
      setBusy(false)
    }
  }

  const clear = (form = true) => {
    if (form) {
      setEmail('')
      setNote('')
    }
    setEmailed(null)
    setSent(null)
  }

  /** Add to the list and email the invite; if only the email failed, offer the text instead. */
  const sendEmail = (who: string, withNote: string, fromForm = true) =>
    run(async () => {
      try {
        await emailInvite(who, withNote)
        clear(fromForm)
        setEmailed(who.toLowerCase())
      } catch (e) {
        if (e instanceof InviteEmailError && e.allowed) {
          clear(fromForm)
          setSent(who)
        }
        throw e
      }
    })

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
          sendEmail(email.trim(), note)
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
          {busy ? 'Sending…' : 'Send invite'}
        </button>
        <button
          className="btn outline wide"
          type="button"
          disabled={busy || !isEmail(email)}
          onClick={() => {
            const who = email.trim()
            run(async () => {
              await addInvite(who, note)
              clear()
              setSent(who)
            })
          }}
        >
          Add and send it myself
        </button>
      </form>
      {err && <p className="error small">{err}</p>}

      {emailed && (
        <div className="card confirm-ok">
          <div className="card-title">Invite emailed to {emailed}</div>
          <p className="small">
            It comes from codes@mail.shotgradegolf.com. If it isn't in their inbox in a minute or two, have them check <strong>Spam</strong>.
          </p>
          <div className="row-between">
            <button className="btn outline" onClick={() => setSent(emailed)}>
              Also send by text
            </button>
            <button className="btn" onClick={() => setEmailed(null)}>
              Done
            </button>
          </div>
        </div>
      )}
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
              <button className="link" disabled={busy} onClick={() => sendEmail(m.email, '', false)}>
                Email again
              </button>
              <button className="link" onClick={() => setSent(m.email)}>
                Send by text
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
