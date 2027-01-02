import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  addInvite,
  emailInvite,
  InviteEmailError,
  inviteMessage,
  isEmail,
  listMembers,
  removeInvite,
  searchMembers,
  setFree,
  type Member,
} from '../data/cloud'
import { cardHash, getCardLink, newCardLink, setCardLink, type CardLink } from '../data/card'
import { TopBar } from './NewRound'
import { fmtDate } from './format'
import type { View } from '../App'

const appUrl = () => `${location.origin}${location.pathname}`

/** Admin-only: invite golfers, find anyone with an account, and make accounts free. */
export function Golfers({ go }: { go: (v: View) => void }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [inviteFree, setInviteFree] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [query, setQuery] = useState('')
  /** The golfer whose Free switch just changed, and which way. */
  const [changed, setChanged] = useState<{ email: string; free: boolean } | null>(null)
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
      setInviteFree(false)
      setInviting(false)
    }
    setEmailed(null)
    setSent(null)
  }

  /** The golfer is on the list by now, so a failure here only means the switch needs another try. */
  const makeFree = async (who: string) => {
    try {
      await setFree(who, true)
    } catch {
      throw new Error(`${who} is invited, but Free didn't save. Turn it on in the list below.`)
    }
  }

  const toggleFree = (m: Member) =>
    run(async () => {
      const free = !m.is_free
      setChanged(null)
      await setFree(m.email, free)
      setChanged({ email: m.email, free })
    })

  /** Add to the list and email the invite; if only the email failed, offer the text instead. */
  const sendEmail = (who: string, withNote: string, free = false, fromForm = true) =>
    run(async () => {
      try {
        await emailInvite(who, withNote)
        clear(fromForm)
        setEmailed(who.toLowerCase())
      } catch (e) {
        if (e instanceof InviteEmailError && e.allowed) {
          clear(fromForm)
          setSent(who)
          if (free) await makeFree(who)
        }
        throw e
      }
      if (free) await makeFree(who)
    })

  const inviteActions = (m: Member) =>
    removing === m.email ? (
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
        <button className="link" disabled={busy} onClick={() => sendEmail(m.email, '', false, false)}>
          Email again
        </button>
        <button className="link" onClick={() => setSent(m.email)}>
          Send by text
        </button>
        <button className="link danger" onClick={() => setRemoving(m.email)}>
          Remove
        </button>
      </div>
    )

  const inviteForm = () => (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        sendEmail(email.trim(), note, inviteFree)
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
      <label className="switch-row invite-free">
        <span>
          <strong>Free</strong>
          <span className="muted small"> · never has to pay</span>
        </span>
        <input type="checkbox" className="switch" checked={inviteFree} onChange={(e) => setInviteFree(e.target.checked)} />
      </label>
      <button className="btn primary wide" type="submit" disabled={busy || !isEmail(email)}>
        {busy ? 'Sending…' : 'Send Invite'}
      </button>
      <button
        className="btn outline wide"
        type="button"
        disabled={busy || !isEmail(email)}
        onClick={() => {
          const who = email.trim()
          const free = inviteFree
          run(async () => {
            await addInvite(who, note)
            clear()
            setSent(who)
            if (free) await makeFree(who)
          })
        }}
      >
        Add and Send It Myself
      </button>
      <button className="link" type="button" onClick={() => setInviting(false)}>
        Cancel
      </button>
    </form>
  )

  const searching = query.trim() !== ''
  const shown = searchMembers(members ?? [], query)
  const joined = shown.filter((m) => m.signed_up_at)
  const free = joined.filter((m) => m.is_free)
  const others = joined.filter((m) => !m.is_free)
  const pending = shown.filter((m) => !m.signed_up_at)
  const row = (m: Member) => (
    <GolferCard key={m.email} m={m} busy={busy} changed={changed?.email === m.email ? changed.free : null} onFree={() => toggleFree(m)}>
      {!m.signed_up_at && inviteActions(m)}
    </GolferCard>
  )

  return (
    <div className="page">
      <TopBar title="Golfers" onBack={() => go({ name: 'settings' })} />
      <p className="muted small">
        Only admins see this screen. Turn on <strong>Free</strong> and that golfer never has to pay.
      </p>
      {!inviting && (
        <button className="btn primary wide" onClick={() => setInviting(true)}>
          Invite a Golfer
        </button>
      )}
      {inviting && inviteForm()}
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
      <CardLinkPanel />

      {members && (
        <label className="field golfer-search">
          Search
          <input
            type="search"
            autoCapitalize="off"
            autoComplete="off"
            placeholder="Name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      {members && searching && (
        <>
          <h2>
            {shown.length} {shown.length === 1 ? 'Golfer' : 'Golfers'} Found
          </h2>
          {shown.map(row)}
        </>
      )}
      {members && !searching && (
        <>
          {pending.length > 0 && <h2>Waiting to Sign Up ({pending.length})</h2>}
          {pending.map(row)}
          {free.length > 0 && <h2>Free Accounts ({free.length})</h2>}
          {free.map(row)}
          {others.length > 0 && <h2>{free.length > 0 ? 'Everyone Else' : 'Signed Up'} ({others.length})</h2>}
          {others.map(row)}
        </>
      )}
      {!members && !err && <p className="muted">Loading…</p>}
    </div>
  )
}

/** One golfer: who they are, how they're using ShotGrade, and the Free switch. */
function GolferCard({
  m,
  busy,
  changed,
  onFree,
  children,
}: {
  m: Member
  busy: boolean
  /** Which way the switch just went, or null. */
  changed: boolean | null
  onFree: () => void
  children: ReactNode
}) {
  const name = m.display_name ?? m.email
  return (
    <div className="card">
      <div className="golfer-row">
        <div className="golfer-who">
          <div className="card-title">{name}</div>
          {m.display_name && <div className="muted small">{m.email}</div>}
          <div className="muted small">
            {m.signed_up_at ? (
              <>
                Joined {fmtDate(m.signed_up_at.slice(0, 10))} · {m.rounds} {m.rounds === 1 ? 'round' : 'rounds'}
                {m.last_synced_at ? ` · last synced ${fmtDate(m.last_synced_at.slice(0, 10))}` : ''}
              </>
            ) : (
              <>Invited {fmtDate(m.invited_at.slice(0, 10))}</>
            )}
            {m.note ? ` · ${m.note}` : ''}
          </div>
        </div>
        {m.is_admin ? (
          <span className="muted small">Admin</span>
        ) : (
          <label className={`free-switch ${m.is_free ? 'on' : ''}`}>
            <input
              type="checkbox"
              className="switch"
              aria-label={`Free account for ${name}`}
              checked={!!m.is_free}
              disabled={busy}
              onChange={onFree}
            />
            Free
          </label>
        )}
      </div>
      {changed !== null && (
        <p className="callout small" role="status">
          {changed
            ? `${name} now has a free account.`
            : `${name} is back to a regular account and keeps every round.`}
        </p>
      )}
      {children}
    </div>
  )
}

/** The link behind the QR code on ShotGrade cards: make it, copy it, turn it off. */
function CardLinkPanel() {
  const [link, setLink] = useState<CardLink | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [replacing, setReplacing] = useState(false)

  useEffect(() => {
    getCardLink().then(setLink, (e) => setErr(e instanceof Error ? e.message : String(e)))
  }, [])

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    setCopied(false)
    try {
      await f()
      setLink(await getCardLink())
      setReplacing(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (link === undefined && !err) return null
  const url = link ? `${appUrl()}${cardHash(link.code)}` : ''
  return (
    <div className="card">
      {link ? (
        <label className="switch-row">
          <span className="card-title">Card Link</span>
          <input
            type="checkbox"
            className="switch"
            aria-label="Card link on"
            checked={link.is_on}
            disabled={busy}
            onChange={() => run(() => setCardLink(!link.is_on))}
          />
        </label>
      ) : (
        <div className="card-title">Card Link</div>
      )}
      <p className="small">
        {link && !link.is_on
          ? "Off. Scanning a card won't sign anyone up. Golfers who already joined aren't affected."
          : 'The QR code on your ShotGrade cards. Anyone who scans it can sign up with just their email.'}
      </p>
      {link === null && (
        <button className="btn outline wide" disabled={busy} onClick={() => run(newCardLink)}>
          Make the Card Link
        </button>
      )}
      {link && (
        <>
          <pre className="invite-text small card-link">{url}</pre>
          <p className="muted small">
            {link.joined} {link.joined === 1 ? 'golfer' : 'golfers'} joined with it · {link.last_day} of {link.daily_limit} sign-ups
            used in the last 24 hours
          </p>
          {replacing ? (
            <>
              <p className="small">
                <strong>Every card already printed will stop working for good.</strong> You'd need new cards with the new link.
              </p>
              <div className="row-between">
                <button className="btn" disabled={busy} onClick={() => setReplacing(false)}>
                  Keep This Link
                </button>
                <button className="btn danger-solid" disabled={busy} onClick={() => run(newCardLink)}>
                  Replace It
                </button>
              </div>
            </>
          ) : (
            <div className="row-between">
              <button
                className="link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url)
                    setCopied(true)
                  } catch {
                    setErr("Couldn't copy. Press and hold the link to copy it.")
                  }
                }}
              >
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              <button className="link danger" disabled={busy} onClick={() => setReplacing(true)}>
                Replace Link
              </button>
            </div>
          )}
        </>
      )}
      {err && <p className="error small">{err}</p>}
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
