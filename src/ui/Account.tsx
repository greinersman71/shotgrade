import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveRound } from '../data/db'
import { claimDevice, forgetThisDevice, resetDeviceFor } from '../data/sync'
import { syncNow, useSyncStatus } from '../data/syncRunner'
import { fmtDate } from './format'
import { cloudConfigured, deleteAccount, isValidCode, sendCode, signOut, useIsAdmin, useIsFree, useSession, verifyCode } from '../data/cloud'
import { clearFriendsCache } from '../data/friends'
import { clearMatchesCache } from '../data/matches'
import { joinWithCard } from '../data/card'
import { PRIVACY_HASH } from './Privacy'
import { clearCachedName, MAX_NAME, saveDisplayName, useDisplayName } from '../data/profile'

/** Set after Delete My Account, so the signed-out screen can say it worked. */
let justDeleted = false
export const accountJustDeleted = () => justDeleted

/** Settings > Account: who's signed in, their name, sync and account deletion. Rounds always stay on this device too. */
export function Account() {
  const session = useSession()
  const displayName = useDisplayName(session?.user.id)
  const isFree = useIsFree(session?.user.id)
  const [busy, setBusy] = useState(false)

  if (!cloudConfigured) {
    return (
      <>
        <p className="muted small">Accounts aren't switched on in this version yet. Your rounds stay on this device.</p>
      </>
    )
  }
  if (session === undefined) return null

  if (!session) return <SignInForm />

  return (
    <>
      <div className="card signed-in">
        <div className="signed-in-who">
          <div className="card-title">{displayName ?? 'Signed In'}</div>
          <div className="muted small">{session.user.email}</div>
        </div>
        <button
          className="btn outline small-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await signOut()
              clearCachedName()
              clearFriendsCache()
              clearMatchesCache()
            } finally {
              setBusy(false)
            }
          }}
        >
          Sign out
        </button>
      </div>
      {isFree && (
        <div className="card">
          <div className="card-title">Free Account</div>
          <div className="muted small">Everything in ShotGrade, at no charge.</div>
        </div>
      )}
      <NameField key={displayName ?? ''} userId={session.user.id} current={displayName} />
      <SyncPanel userId={session.user.id} email={session.user.email} />
      <DeleteAccount userId={session.user.id} />
    </>
  )
}

/**
 * Sign in with an emailed code. Accounts are invite-only; the server enforces that.
 * With a card's code, a golfer who has no invite is added first, so the same two steps sign them up.
 */
export function SignInForm({ card }: { card?: string }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr(null)
    try {
      await f()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {!card ? (
        <p className="muted small">ShotGrade accounts are invite-only. Use the email you joined or were invited with.</p>
      ) : (
        step === 'email' && <p className="center">Type your email and we'll send you a code. That's all you need.</p>
      )}
      {step === 'email' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              if (card) await joinWithCard(card, email)
              await sendCode(email)
              setStep('code')
            })
          }}
        >
          <label className="field">
            Email
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button className="btn primary wide" type="submit" disabled={busy || !email.includes('@')}>
            {busy ? 'Sending…' : card ? 'Email Me a Code' : 'Email Me a Sign-In Code'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(() => verifyCode(email, code))
          }}
        >
          <p className="small">
            We sent a code to <strong>{email.trim()}</strong>. Type it here; there's no need to tap the email.
          </p>
          <label className="field">
            Sign-in code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d*"
              maxLength={10}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <button className="btn primary wide" type="submit" disabled={busy || !isValidCode(code)}>
            {busy ? 'Checking…' : 'Sign In'}
          </button>
          <div className="row-between">
            <button type="button" className="link" disabled={busy} onClick={() => run(() => sendCode(email))}>
              Send a new code
            </button>
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                setStep('email')
                setCode('')
                setErr(null)
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}
      {err && <p className="error small">{err}</p>}
      <p className="muted small">
        How we handle your information: <a className="text-link" href={PRIVACY_HASH}>Privacy Policy</a>
      </p>
    </>
  )
}

function ago(iso: string | undefined): string {
  if (!iso) return ''
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString()
}

/** Sync state, the first-sign-in upload question, and copies replaced by newer edits. */
function SyncPanel({ userId, email }: { userId: string; email?: string }) {
  const status = useSyncStatus()
  const waiting = useLiveQuery(() => db.outbox.count(), []) ?? 0
  const backups = useLiveQuery(() => db.backups.orderBy('savedAt').reverse().toArray(), []) ?? []
  const lastOk = useLiveQuery(() => db.meta.get('sync'), [])?.lastSyncedAt
  const [later, setLater] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const last = status.last

  if (last?.state === 'needs-claim' && !later) {
    const n = last.localRounds
    return (
      <div className="card confirm-ok">
        <div className="card-title">
          Upload the {n} {n === 1 ? 'round' : 'rounds'} on this device to your account?
        </div>
        <p className="small">They stay on this device too. After this, every round you play backs up automatically.</p>
        <div className="row-between">
          <button className="btn" onClick={() => setLater(true)}>
            Not now
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              await claimDevice(userId, email)
              await syncNow()
            }}
          >
            Upload
          </button>
        </div>
      </div>
    )
  }
  if (last?.state === 'needs-claim') {
    return (
      <p className="muted small">
        Rounds on this device aren't backed up yet.{' '}
        <button className="link" onClick={() => setLater(false)}>
          Upload them
        </button>
      </p>
    )
  }

  if (last?.state === 'other-owner') {
    return (
      <div className="card confirm">
        <div className="card-title">This device has another account's rounds</div>
        <p className="small">
          They belong to {last.ownerEmail ?? 'a different account'}, so they won't be added to yours and nothing syncs
          here. Sign in as that account, or remove them from this device to use yours.
        </p>
        {!confirmReset ? (
          <button className="btn danger" onClick={() => setConfirmReset(true)}>
            Remove them from this device
          </button>
        ) : (
          <div className="row-between">
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              className="btn danger-solid"
              onClick={async () => {
                await resetDeviceFor(userId, email)
                setConfirmReset(false)
                await syncNow()
              }}
            >
              Remove and use mine
            </button>
          </div>
        )}
      </div>
    )
  }

  const line = status.running
    ? 'Syncing…'
    : status.error
      ? status.error
      : waiting > 0
        ? `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting to upload`
        : lastOk
          ? `Backed up · synced ${ago(lastOk)}`
          : 'Not synced yet'

  return (
    <>
      <div className="row-between">
        <span className={`small ${status.error ? 'error' : 'muted'}`}>{line}</span>
        <button className="link" disabled={status.running} onClick={() => syncNow()}>
          Sync now
        </button>
      </div>
      {backups.length > 0 && (
        <>
          <h3 className="small">Copies Replaced by a Newer Edit</h3>
          <p className="muted small">
            The same round was changed on two devices before syncing, so the newer edit was kept. Restore a copy to make it
            the current version again.
          </p>
          {backups.map((b) => (
            <div key={b.seq} className="card">
              <div className="card-title">
                {b.round.course.name}, {fmtDate(b.round.date)}
              </div>
              <div className="muted small">Replaced {ago(b.savedAt)}</div>
              <div className="row-between">
                <button className="link danger" onClick={() => db.backups.delete(b.seq!)}>
                  Discard
                </button>
                <button
                  className="link"
                  onClick={async () => {
                    await saveRound({ ...b.round, updatedAt: new Date().toISOString() })
                    await db.backups.delete(b.seq!)
                  }}
                >
                  Restore this copy
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  )
}

/** Settings > Account: the name ShotGrade greets you with and shows on the invite list. */
function NameField({ userId, current }: { userId: string; current: string | null }) {
  const [value, setValue] = useState(current ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = value.trim().replace(/\s+/g, ' ') !== (current ?? '')
  return (
    <form
      className="name-field"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setMsg(null)
        try {
          await saveDisplayName(userId, value)
          setMsg({ ok: true, text: 'Saved.' })
        } catch (err) {
          setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) })
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        Your name
        <div className="name-row">
          <input
            value={value}
            maxLength={MAX_NAME}
            autoComplete="given-name"
            placeholder="e.g. Gary"
            onChange={(e) => {
              setValue(e.target.value)
              setMsg(null)
            }}
          />
          <button className="btn outline small-btn" type="submit" disabled={busy || !changed}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </label>
      {msg && <p className={msg.ok ? 'muted small' : 'error small'}>{msg.text}</p>}
    </form>
  )
}

/**
 * Settings > Account: delete the account and all of its data, for good (app stores require this).
 * Two steps: the red outline button opens a card that says what goes; only its solid red button deletes.
 */
function DeleteAccount({ userId }: { userId: string }) {
  const isAdmin = useIsAdmin(userId)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (isAdmin) {
    return (
      <div className="delete-account">
        <h3 className="small">Delete My Account</h3>
        <p className="muted small">Admins can't delete their own account in the app, so the invite list always has one.</p>
      </div>
    )
  }

  return (
    <div className="delete-account">
      {!open ? (
        <button className="btn danger-outline wide" onClick={() => setOpen(true)}>
          Delete My Account
        </button>
      ) : (
        <div className="card confirm">
          <div className="card-title">Delete Your Account for Good?</div>
          <p className="small">This permanently deletes, and can't be undone:</p>
          <ul className="small">
            <li>Your sign-in, name and email</li>
            <li>Every round, shot grade and course in your cloud backup</li>
            <li>Your friends, your shared ShotGrade Index and your live games</li>
            <li>The rounds saved on this device</li>
          </ul>
          <p className="muted small">
            Want to keep a round? Export it from its report first. To use ShotGrade again later, you'll need a new invite.
          </p>
          <div className="row-between">
            <button className="btn" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              className="btn danger-solid"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setErr(null)
                try {
                  await deleteAccount()
                  justDeleted = true
                  await signOut()
                  await forgetThisDevice()
                  clearCachedName()
                  clearFriendsCache()
                  clearMatchesCache()
                } catch (e) {
                  setErr(e instanceof Error ? e.message : String(e))
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Deleting…' : 'Delete Forever'}
            </button>
          </div>
          {err && <p className="error small">{err}</p>}
        </div>
      )}
    </div>
  )
}
