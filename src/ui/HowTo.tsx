import { BrandBlock } from './Brand'
import { TopBar } from './NewRound'
import { STEPS, TUTORIAL_VIDEO_ID } from './tutorial'

/**
 * Public how-to page (…/shotgrade/#/how-to). Works before sign-in, so it can go in the invite.
 * Back returns to the screen it was opened from: Settings, or Home when opened from the invite link.
 */
export function HowTo({ onOpenApp }: { onOpenApp: () => void }) {
  return (
    <div className="page howto">
      <TopBar title="" onBack={onOpenApp} />
      <BrandBlock />
      <div className="pmi">PLAY. MEASURE. IMPROVE.</div>
      <h1 className="howto-title">How to Use ShotGrade</h1>
      <p className="muted">Two minutes to read. About two seconds a shot on the course.</p>

      {TUTORIAL_VIDEO_ID && (
        <div className="howto-video">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(TUTORIAL_VIDEO_ID)}?rel=0&playsinline=1`}
            title="ShotGrade in 60 seconds"
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            loading="lazy"
          />
        </div>
      )}

      <h2>Get Set Up</h2>
      <ol className="howto-setup">
        <li>
          Open <strong>{`${location.host}${location.pathname}`.replace(/\/$/, '')}</strong> on your phone and add it to
          your home screen. <strong>iPhone:</strong> in Safari, tap <strong>Share</strong>, then{' '}
          <strong>Add to Home Screen</strong>. <strong>Android:</strong> in Chrome, tap the <strong>⋮</strong> menu,
          then <strong>Add to Home screen</strong> (or <strong>Install app</strong>).
        </li>
        <li>
          Open ShotGrade from your home screen. Go to <strong>Settings › Account</strong> and sign in with the
          email you were invited with.
        </li>
        <li>
          Type the code we email you. Check your <strong>Spam</strong> folder if it doesn't show up.
        </li>
      </ol>
      <p className="muted small">
        Signing in backs up your rounds privately. Nobody else sees them. You can also use ShotGrade without
        signing in; rounds then stay on that phone.
      </p>

      {STEPS.slice(1).map((s, i) => (
        <section key={s.id} className="howto-step">
          <h2>
            {i + 1}. {s.title}
          </h2>
          <div className="howto-step-row">
            <div className="tut-body">{s.body}</div>
            {s.art}
          </div>
        </section>
      ))}

      <h2>Your ShotGrade Index</h2>
      <p className="small">
        After three finished 18-hole rounds, ShotGrade works out your <strong>ShotGrade Index</strong>: an unofficial
        estimate using the same public formula as the World Handicap System. It averages your best 8 of your last 20
        rounds, so not every round counts, and the app shows you which ones do. Your handicap tells you what you shoot;
        your grades tell you why.
      </p>

      <h2>Grading Guide</h2>
      <ul className="small">
        <li>
          <strong>A</strong> Excellent: essentially the shot you intended.
        </li>
        <li>
          <strong>B</strong> Acceptable: within reasonable tolerance.
        </li>
        <li>
          <strong>C</strong> Poor: a meaningful departure from the intention.
        </li>
        <li>
          <strong>D</strong> Costly: a severe miss or breakdown.
        </li>
      </ul>
      <p className="small">
        A good strike that misses because you misread the wind or line is still a C. The grade is the result
        against what you meant to do.
      </p>

      <button className="btn primary big" onClick={onOpenApp}>
        Open ShotGrade
      </button>
    </div>
  )
}
