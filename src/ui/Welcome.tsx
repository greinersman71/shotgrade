import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data/db'
import { accountJustDeleted, SignInForm } from './Account'
import { BrandBlock } from './Brand'
import { TopBar } from './NewRound'
import { PRIVACY_HASH } from './Privacy'
import { SAMPLE_HASH } from './SampleRound'
import { HOW_TO_HASH } from './tutorial'

/** What anyone without an account sees: what ShotGrade does, a sample round, and the way in. */
export function Welcome({ signingIn, setSigningIn }: { signingIn: boolean; setSigningIn: (on: boolean) => void }) {
  const waiting = useLiveQuery(() => db.rounds.count(), []) ?? 0
  const [deleted] = useState(accountJustDeleted)

  if (signingIn)
    return (
      <div className="page">
        <TopBar title="Sign In" onBack={() => setSigningIn(false)} />
        <SignInForm />
      </div>
    )

  return (
    <div className="page">
      <BrandBlock compact />
      <div className="pmi">PLAY. MEASURE. IMPROVE.</div>
      {deleted && (
        <p className="callout small">Your account and all of its data were deleted. Thanks for playing ShotGrade.</p>
      )}
      <h1 className="welcome-title">
        See Why You Shoot
        <br />
        What You Shoot
      </h1>
      <ul className="welcome-points">
        <li>
          <span className="welcome-grade g-A" aria-hidden="true">A</span>
          <span>
            <strong>Grade every shot, A to D.</strong> It takes about two seconds.
          </span>
        </li>
        <li>
          <span className="welcome-grade g-D" aria-hidden="true">D</span>
          <span>
            <strong>See what cost you strokes,</strong> in plain words, right after the round.
          </span>
        </li>
        <li>
          <span className="welcome-grade g-B" aria-hidden="true">B</span>
          <span>
            <strong>Practice what matters,</strong> with a routine built from your own rounds.
          </span>
        </li>
      </ul>
      {waiting > 0 && !deleted && (
        <p className="callout small">
          {waiting === 1 ? 'The round' : `The ${waiting} rounds`} on this device {waiting === 1 ? 'is' : 'are'} safe. Sign in to
          open {waiting === 1 ? 'it' : 'them'}.
        </p>
      )}
      <button className="btn primary big" onClick={() => setSigningIn(true)}>
        Sign In
      </button>
      <p className="muted small center">ShotGrade is invite-only for now. Use the email you joined or were invited with.</p>
      <a className="btn outline wide" href={SAMPLE_HASH}>
        See a Sample Round
      </a>
      <p className="welcome-links small">
        <a className="text-link" href={HOW_TO_HASH}>
          How-To Guide
        </a>
        <a className="text-link" href={PRIVACY_HASH}>
          Privacy Policy
        </a>
      </p>
    </div>
  )
}
