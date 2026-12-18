import { useState } from 'react'
import { cloudConfigured, isValidCode, sendCode, signOut, useSession, verifyCode } from '../data/cloud'

/** Settings > Account: sign in with an emailed code. Invite-only; rounds always stay on this device too. */
export function Account() {
  const session = useSession()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (!cloudConfigured) {
    return (
      <>
        <h2>Account</h2>
        <p className="muted small">Accounts aren't switched on in this version yet. Your rounds stay on this device.</p>
      </>
    )
  }
  if (session === undefined) return <h2>Account</h2>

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

  if (session) {
    return (
      <>
        <h2>Account</h2>
        <div className="card">
          <div className="card-title">Signed in</div>
          <div className="muted small">{session.user.email}</div>
        </div>
        <p className="muted small">Cloud backup of your rounds is coming next. For now they stay on this device.</p>
        <button className="btn" disabled={busy} onClick={() => run(signOut)}>
          Sign out
        </button>
      </>
    )
  }

  return (
    <>
      <h2>Account</h2>
      <p className="muted small">ShotGrade accounts are invite-only. Sign in with the email you were invited with.</p>
      {step === 'email' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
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
            {busy ? 'Sending…' : 'Email me a sign-in code'}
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
            {busy ? 'Checking…' : 'Sign in'}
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
    </>
  )
}
