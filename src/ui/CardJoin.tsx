import { SignInForm } from './Account'
import { BrandBlock } from './Brand'
import { SAMPLE_HASH } from './SampleRound'

/** What the QR code on a ShotGrade card opens: sign up with just an email and the code we send to it. */
export function CardJoin({ code, onSignIn }: { code: string; onSignIn: () => void }) {
  return (
    <div className="page">
      <BrandBlock compact />
      <h1 className="welcome-title">Your Card Is Your Invite</h1>
      <SignInForm card={code} />
      <p className="welcome-links small">
        <a className="text-link" href={SAMPLE_HASH}>
          See a Sample Round
        </a>
        <button className="link text-link" onClick={onSignIn}>
          I Have an Account
        </button>
      </p>
    </div>
  )
}

/** Already opened from the home screen, so there is nothing to install. */
const installed = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/**
 * Shown once, right after signing up from a card. Invited golfers get these steps in their invite; a card
 * has no room for them. The home-screen app keeps its own sign-in on iPhone, so say so before it surprises them.
 */
export function CardWelcome({ onDone }: { onDone: () => void }) {
  return (
    <div className="page">
      <BrandBlock compact />
      <h1 className="welcome-title">You're In!</h1>
      {!installed() && (
        <div className="card">
          <div className="card-title">Put ShotGrade on Your Home Screen</div>
          <p className="small">It opens like any other app, and works on the course with no signal.</p>
          <ul className="small">
            <li>
              <strong>iPhone:</strong> in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
            </li>
            <li>
              <strong>Android:</strong> in Chrome, tap the <strong>⋮</strong> menu, then <strong>Add to Home screen</strong>{' '}
              (or <strong>Install app</strong>).
            </li>
          </ul>
          <p className="small">
            Then open it from there. If it asks you to sign in, use the same email and we'll send a new code. You won't need
            your card again.
          </p>
        </div>
      )}
      <button className="btn primary big" onClick={onDone}>
        Continue
      </button>
    </div>
  )
}
