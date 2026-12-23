import type { View } from '../App'
import { TopBar } from './NewRound'
import { useIndexSummary } from './useIndex'

/** Help & Guides: How the ShotGrade Index Works. Written for golfers who have never read the handicap rules. */
export function IndexGuide({ back, go }: { back: View; go: (v: View) => void }) {
  const s = useIndexSummary()
  const recent = s?.entries.filter((e) => e.recent) ?? []
  const counts = [...recent].reverse().find((e) => e.counts)
  const doesnt = [...recent].reverse().find((e) => !e.counts && (!counts || e.gross > counts.gross))

  return (
    <div className="page index-guide">
      <TopBar title="Index Guide" onBack={() => go(back)} />
      <h1 className="howto-title">How the ShotGrade Index Works</h1>
      <IndexDisclaimer />

      <h2>What It Is</h2>
      <p>
        Your ShotGrade Index estimates your <strong>potential</strong>, not your average. It uses the same public formula
        as the World Handicap System. Every finished 18-hole round goes into it automatically.
      </p>

      <h2>Not Every Round Counts</h2>
      <p>
        Only your <strong>best 8 of your last 20</strong> rounds make up your index. That's why most golfers shoot 3 or
        more strokes above their index on a typical day, and that's normal.
      </p>
      {counts && doesnt && (
        <p className="callout small">
          Right now your {counts.gross} at {counts.courseName} counts. Your {doesnt.gross} at {doesnt.courseName} doesn't.
        </p>
      )}
      <p className="small">With fewer than 20 rounds, a smaller number of your best rounds is used:</p>
      <table className="audit">
        <thead>
          <tr>
            <th>Rounds</th>
            <th>Best rounds used</th>
            <th>Adjustment</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['3', '1', '−2.0'],
            ['4', '1', '−1.0'],
            ['5', '1', ''],
            ['6', '2', '−1.0'],
            ['7–8', '2', ''],
            ['9–11', '3', ''],
            ['12–14', '4', ''],
            ['15–16', '5', ''],
            ['17–18', '6', ''],
            ['19', '7', ''],
            ['20+', '8 of last 20', ''],
          ].map(([n, k, a]) => (
            <tr key={n}>
              <td>{n}</td>
              <td>{k}</td>
              <td>{a}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Bad Holes Are Capped</h2>
      <p>
        One blow-up hole shouldn't wreck your index, so each hole counts as no worse than <strong>net double bogey</strong>:
        par, plus 2, plus any handicap strokes you get on that hole. On a par 4 where you get a stroke, anything over 7
        counts as 7. Until you have an index (your first 3 rounds), the cap is par + 5.
      </p>

      <h2>Harder Courses Count More</h2>
      <p>
        Every set of tees has a <strong>course rating</strong> (what a scratch golfer should shoot) and a{' '}
        <strong>slope</strong> (how much harder it plays for everyone else; 113 is average). The same 85 is a better round
        on a tougher course, so each round is turned into a <strong>differential</strong> that puts every course on the
        same scale.
      </p>

      <h2>The Math, If You Want It</h2>
      <ul className="small">
        <li>
          <strong>Differential</strong> = 113 ÷ Slope × (Adjusted Score − Course Rating)
        </li>
        <li>
          <strong>ShotGrade Index</strong> = average of your lowest differentials (table above), to one decimal, never above
          54.0
        </li>
        <li>
          <strong>Course Handicap</strong> = Index × Slope ÷ 113 + (Course Rating − Par). That's how many strokes you get from
          those tees.
        </li>
        <li>
          <strong>Exceptional round</strong>: a differential 7 or more below your index takes 1.0 off your index (10 or more
          takes 2.0).
        </li>
      </ul>
      <p className="small muted">
        Example: a 90 at Raleigh Golf Association from the Blue tees (67.5 / 119) is 113 ÷ 119 × (90 − 67.5) = 21.4.
      </p>

      <h2>Why It Isn't Official</h2>
      <p className="small">
        An official handicap also adjusts for each day's playing conditions using everyone's scores at the course, has your
        scores reviewed by a club, and caps how fast your index can rise. ShotGrade can't post to GHIN. To get an official
        handicap, join a club or your state golf association.
      </p>
    </div>
  )
}

/**
 * The ShotGrade Index is an estimate, never an official handicap. Shown on Your Index and in the
 * Index Guide. Never call the ShotGrade Index a "Handicap Index": that name belongs to the USGA.
 */
export function IndexDisclaimer() {
  return (
    <p className="index-disclaimer small">
      <strong>Unofficial.</strong> The ShotGrade Index is an estimate for your own use. It isn't a USGA Handicap Index,
      isn't connected to GHIN, and can't be used to enter handicapped events or competitions.
    </p>
  )
}
