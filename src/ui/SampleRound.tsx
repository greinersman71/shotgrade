import { buildRound001 } from '../domain/round001'
import { ReportBody } from './Report'

/** Public address of the sample report (…/#/sample). Works signed out. */
export const SAMPLE_HASH = '#/sample'

const round = buildRound001()

/** A real round's report, for golfers deciding whether to try ShotGrade. */
export function SampleRound({ onBack, onSignIn }: { onBack: () => void; onSignIn?: () => void }) {
  return (
    <ReportBody
      round={round}
      go={onBack}
      sample={{
        onBack,
        intro: (
          <>
            <p className="sample-note">This is a real round, graded shot by shot. Yours will look just like it.</p>
            {onSignIn && (
              <div className="card confirm-ok sample-cta">
                <div className="card-title">What Would Yours Say?</div>
                <p className="small">ShotGrade is invite-only for now. If you have an invite, sign in and start grading.</p>
                <button className="btn primary wide" onClick={onSignIn}>
                  Sign In
                </button>
              </div>
            )}
          </>
        ),
      }}
    />
  )
}
