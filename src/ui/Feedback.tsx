import { useState } from 'react'
import { cloudConfigured, useSession } from '../data/cloud'
import { MAX_FEEDBACK, sendFeedback } from '../data/feedback'

/** Settings > Send Feedback: a short message that ShotGrade's server emails to us. Signed-in golfers only. */
export function Feedback({ onSignIn }: { onSignIn: () => void }) {
  const session = useSession()
  const [text, setText] = useState('')
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing')
  const [err, setErr] = useState<string | null>(null)

  if (!cloudConfigured)
    return <p className="muted small">Accounts aren't switched on in this version yet, so feedback can't be sent.</p>
  if (session === undefined) return null
  if (!session)
    return (
      <>
        <p className="small">Sign in to send feedback, so we know who to write back to.</p>
        <button className="btn outline wide" onClick={onSignIn}>
          Go to Account
        </button>
      </>
    )

  if (state === 'sent')
    return (
      <>
        <p className="callout small" role="status">
          Thanks! Your feedback is on its way. If we have a question, we'll email you at {session.user.email}.
        </p>
        <button
          className="btn outline wide"
          onClick={() => {
            setText('')
            setState('writing')
          }}
        >
          Send Another
        </button>
      </>
    )

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setState('sending')
        setErr(null)
        try {
          await sendFeedback(text)
          setState('sent')
        } catch (x) {
          setErr(x instanceof Error ? x.message : String(x))
          setState('writing')
        }
      }}
    >
      <p className="small">Have an idea, or did something not work? Tell us.</p>
      <label className="field">
        Your feedback
        <textarea
          rows={6}
          maxLength={MAX_FEEDBACK}
          required
          disabled={state === 'sending'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p className="muted small">Your name and email go with it, so we can write back.</p>
      <button className="btn primary wide" type="submit" disabled={state === 'sending' || !text.trim()}>
        {state === 'sending' ? 'Sending…' : 'Send Feedback'}
      </button>
      {err && <p className="error small">{err}</p>}
    </form>
  )
}
