import type { MouseEvent, ReactNode } from 'react'
import { BrandBlock } from './Brand'
import { TopBar } from './NewRound'
import { STEPS, TUTORIAL_VIDEO_ID } from './tutorial'
import { PRIVACY_HASH } from './Privacy'
import { SAMPLE_HASH } from './SampleRound'

/**
 * Public How-To Guide (…/shotgrade/#/how-to). Works before sign-in, so it can go in the invite.
 * Back returns to the screen it was opened from: Settings, or Home when opened from the invite link.
 * Every feature gets a section here and a line in FEATURES, which links to it.
 */

interface Feature {
  /** Id of the section the line links to. */
  id: string
  name: string
  blurb: string
}

const stepId = (id: string) => `howto-${id}`

/** The feature list at the top of the guide, in page order. */
const FEATURES: Feature[] = [
  { id: 'howto-setup', name: 'Get Set Up', blurb: 'install on your phone and sign in' },
  { id: stepId('start'), name: 'Start a Round', blurb: 'two taps on your own, or set up a group' },
  { id: stepId('grade'), name: 'Grade Each Shot', blurb: 'A to D in about two seconds' },
  { id: stepId('miss'), name: 'Miss Reasons', blurb: 'why a C or D went wrong' },
  { id: stepId('hole'), name: 'Hole Review', blurb: 'fairway, green in regulation and putts' },
  { id: stepId('report'), name: 'Round Report and Recap', blurb: 'your Potential Score, your #1 priority, what drove your score and the shots behind it, plus Trends' },
  { id: stepId('practice'), name: 'Practice', blurb: 'what to work on, with a routine built from your rounds and a score for every drill' },
  { id: 'howto-index', name: 'ShotGrade Index', blurb: 'an unofficial handicap estimate' },
  { id: 'howto-friends', name: 'Friends', blurb: 'share your index and rounds with golfers you choose' },
  { id: 'howto-playing-with', name: 'Playing With', blurb: 'who gets strokes, and on which holes' },
  { id: 'howto-live-match', name: 'Live Match', blurb: 'a match scoreboard on both phones, and Why You Won' },
  { id: 'howto-live-stroke', name: 'Live Stroke Play', blurb: 'a net leaderboard for up to four golfers' },
  { id: 'howto-account', name: 'Your Account', blurb: 'sign out, or delete your account and data' },
  { id: 'howto-grading', name: 'Grading Guide', blurb: 'what A, B, C and D mean' },
  { id: 'howto-feedback', name: 'Send Feedback', blurb: 'tell us an idea or a problem' },
  { id: 'howto-privacy', name: 'Privacy', blurb: 'what we keep, and who can see it' },
]

/**
 * Scrolls to a section without touching the URL hash: the hash is the app's router, so a plain
 * #section link would close the guide.
 */
function jumpTo(e: MouseEvent, id: string) {
  e.preventDefault()
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function Section({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="howto-section">
      <h2>{title}</h2>
      {children}
      <a className="howto-top small" href="#top" onClick={(e) => jumpTo(e, 'howto-features')}>
        Back to features ↑
      </a>
    </section>
  )
}

/** How Potential Score and the #1 priority are worked out. */
function PotentialDetails() {
  return (
    <>
      <p className="small">
        <strong>Potential Score.</strong> One stroke comes off each over-par hole that had a costly shot (D), a penalty or a
        three-putt, and never more than one a hole. C shots alone don't count. Tap <strong>See the Holes</strong> to see
        which ones and why. It's an estimate built from your own grades, not a strokes gained calculation, and it shows once
        the round is finished.
      </p>
      <p className="small">
        <strong>Your #1 Priority.</strong> The part of your game that showed up on the most of those holes. It needs at least two
        holes, so a cleaner round may not have one. Recovery shots are left out, because they start with a miss somewhere
        else. It covers one round, while Practice looks at your last 5, so the two can differ.
      </p>
    </>
  )
}

/** What opens from a recap card, a score bar or the #1 priority. */
function BreakdownDetails() {
  return (
    <>
      <p className="small">
        <strong>The Shots Behind a Stat.</strong> Tap any <strong>Round Recap</strong> card, any bar under{' '}
        <strong>What Drove the Score?</strong>, or <strong>See the Shots</strong> on your #1 Priority. You'll see the pattern
        first, such as how many misses were short, then the holes. The shots that matter stay bright and the rest of the
        hole is faded. It opens on what cost you; tap <strong>A and B</strong> for your good shots.
      </p>
      <p className="small">
        Putting opens on your three-putts, even if you graded each putt well. Short Game opens on the missed greens where you
        didn't save par, which shows whether it was the chip or the putts. That part uses the green in regulation you marked
        on each hole.
      </p>
    </>
  )
}

/** Fixing a finished round, which the walkthrough card only mentions. */
function EditDetails() {
  return (
    <p className="small">
      <strong>Fixing a round.</strong> Open its report and tap <strong>Edit</strong>. Pick a hole and tap a shot to change or
      delete it, or tap <strong>Change Date</strong> if the round is on the wrong day. The date matters: Trends, Practice and
      your ShotGrade Index all go by your most recent rounds. The course and tees can't be changed after a round starts.{' '}
      <strong>Delete round</strong>, at the bottom of the report, erases it for good, cloud backup included.
    </p>
  )
}

/** More on Practice than fits on a walkthrough card. */
function PracticeDetails() {
  return (
    <>
      <p className="howto-lead">Your grades pick the area, and your misses pick the drills.</p>
      <p className="small">
        <strong>How it picks.</strong> Practice looks at your last 5 finished 18-hole rounds (3 is enough for an early
        read) and counts the C and D shots in each part of your game. A D counts double, and three-putts count
        against your putting even if you graded each putt well. The part with the most is your focus, and the next one is your runner-up. Recovery shots are left out, because they
        start with a miss somewhere else.
      </p>
      <p className="small">
        <strong>How it chooses drills.</strong> The miss reasons you tap decide which drills you get. If you skip them, or no
        miss stands out, you get an all-round routine. The 30-minute routine works on your focus; 60 minutes adds your
        runner-up. Under the time you'll see how many range balls to get and about what size bucket that is (sizes vary by
        range).
      </p>
      <p className="small">
        <strong>Swapping a drill.</strong> Can't do a drill, or don't want to? Tap <strong>Swap This Drill</strong> to
        see others for the same part of your game, with the closest match to your miss first. Your pick stays until you
        build a new plan, and you can switch back. If a drill needs something you may not carry, such as alignment
        sticks, look for <strong>No Gear?</strong> first. The scored test at the end of each part can't be swapped, so its scores
        stay comparable.
      </p>
      <p className="small">
        <strong>Scoring your drills.</strong> Tap <strong>Log Score</strong> on a drill and tap how many good ones you had,
        such as 10 of 15. You'll see how that compares with last time and whether you met the goal. Scoring is optional.
        Your first score also logs the practice; if you'd rather not score, tap <strong>I Practiced This</strong> when
        you're done. Deleting a practice's only score takes the practice off too.
      </p>
      <p className="small">
        <strong>Looking back.</strong> At the bottom of Practice, <strong>My Drills</strong> lists every drill with your
        scores. Tap one to see your scores over time, fix one, or log a score for a drill that isn't in your plan.{' '}
        <strong>Past Plans</strong> keeps every plan you've finished, with your drill scores next to how your rounds
        changed.
      </p>
      <p className="small">
        <strong>Is it working?</strong> Your plan starts the first time you practice it, and the focus stays put until you tap <strong>Build a New Plan</strong>. After three more rounds, ShotGrade compares them
        with the rounds your plan was built from. Small changes show as about the same. Your practice is private; friends don't see it.
      </p>
    </>
  )
}

export function HowTo({ onOpenApp }: { onOpenApp: () => void }) {
  return (
    <div className="page howto">
      <TopBar title="" onBack={onOpenApp} />
      <BrandBlock />
      <div className="pmi">PLAY. MEASURE. IMPROVE.</div>
      <h1 className="howto-title">How-To Guide</h1>
      <p className="muted">Everything ShotGrade does, and how to use it. About two seconds a shot on the course.</p>

      <div className="play-measure">
        <strong>Play. Measure. Improve.</strong>
        <p>
          Your Round Report shows what happened. Trends show what keeps happening. Practice shows what to do about it.
        </p>
      </div>

      <nav id="howto-features" className="howto-features" aria-label="Features">
        <h2>Features</h2>
        <ul>
          {FEATURES.map((f) => (
            <li key={f.id}>
              <a href={`#${f.id}`} onClick={(e) => jumpTo(e, f.id)}>
                {f.name}
              </a>
              <span className="muted">: {f.blurb}</span>
            </li>
          ))}
        </ul>
      </nav>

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

      <Section id="howto-setup" title="Get Set Up">
      <ol className="howto-setup">
        <li>
          Open <strong>{`${location.host}${location.pathname}`.replace(/\/$/, '')}</strong> on your phone and add it to
          your home screen. <strong>iPhone:</strong> in Safari, tap <strong>Share</strong>, then{' '}
          <strong>Add to Home Screen</strong>. <strong>Android:</strong> in Chrome, tap the <strong>⋮</strong> menu,
          then <strong>Add to Home screen</strong> (or <strong>Install app</strong>).
        </li>
        <li>
          Open ShotGrade from your home screen. Tap <strong>Sign In</strong> and use the email you
          joined or were invited with.
        </li>
        <li>
          Type the code we email you. Check your <strong>Spam</strong> folder if it doesn't show up.
        </li>
      </ol>
      <p className="small">
        <strong>Got a ShotGrade card?</strong> Scan its QR code, type your email, then type the code we send you. That's your
        sign-up. After that, add ShotGrade to your home screen as in step 1 and sign in there with the same email.
      </p>
      <p className="muted small">
        You need an invite or a ShotGrade card, and a sign-in, to grade rounds. It backs your rounds up privately; other golfers see only what you
        choose to share. After that ShotGrade works with no signal, so you won't have to sign in on the course. Want a look
        first? <a className="text-link" href={SAMPLE_HASH}>See a sample round</a>.
      </p>
      </Section>

      {STEPS.slice(1).map((s, i) => (
        <Section key={s.id} id={stepId(s.id)} title={`${i + 1}. ${s.title}`}>
          <div className="howto-step-row">
            <div className="tut-body">{s.body}</div>
            {s.art}
          </div>
          {s.id === 'report' && (
            <>
              <PotentialDetails />
              <BreakdownDetails />
              <EditDetails />
            </>
          )}
          {s.id === 'practice' && <PracticeDetails />}
        </Section>
      ))}

      <Section id="howto-index" title="Your ShotGrade Index">
      <p className="small">
        After three finished 18-hole rounds, ShotGrade works out your <strong>ShotGrade Index</strong>: an unofficial
        estimate using the same public formula as the World Handicap System. It averages your best 8 of your last 20
        rounds, so not every round counts, and the app shows you which ones do. Your index tells you what you shoot;
        your grades tell you why.
      </p>
      <p className="small">
        It's for your own use: it isn't a USGA Handicap Index, isn't connected to GHIN, and can't be used to enter
        handicapped events or competitions.
      </p>
      </Section>

      <Section id="howto-friends" title="Friends">
        <p className="small">
          Add golfers you know so you can see each other's ShotGrade Index, and more if you both want. Go to{' '}
          <strong>Settings › Friends</strong>. Golfers you invited, or who invited you, are listed there with an{' '}
          <strong>Add</strong> button, or type a friend's email. Friends need a ShotGrade invite and must be signed in.
          Their request shows up on your Home screen; tap it to accept or decline.
        </p>
        <p className="small">Each of you picks what you share, and you can change it any time:</p>
        <ul className="small">
          <li>
            <strong>Index Only</strong> (the starting level): your ShotGrade Index and how many rounds stand behind it.
          </li>
          <li>
            <strong>Index Rounds</strong>: plus the scorecard of each of your last 20 rounds (date, course, score and
            differential).
          </li>
          <li>
            <strong>All Rounds</strong>: plus every finished round with its shot grades, report and recap.
          </li>
        </ul>
        <p className="small">
          Next to a friend's index is a badge that says how much to trust it: <strong>Building</strong> (fewer than 8
          rounds), <strong>Established</strong>, <strong>Full</strong> (all 20 rounds) or <strong>Stale</strong> (no
          round in 90 days). Tap a friend to see what they share and to change what you share with them.{' '}
          <strong>Remove friend</strong> ends the friendship for both of you.
        </p>
      </Section>

      <Section id="howto-playing-with" title="Playing With">
        <p className="small">
          Playing alone? New Round has your last three courses with your usual tees picked, so it's just{' '}
          <strong>Tee Off</strong>. <strong>Find a Course</strong> looks up a new one, and <strong>All My Courses</strong> lists
          the rest. Date and conditions are tucked under <strong>Date and Conditions</strong>.
        </p>
        <p className="small">
          <strong>Starting on Hole 10.</strong> Sent off the back nine? With 18 holes picked, tap <strong>Change</strong> next
          to <strong>Starting on Hole 1</strong>. If you only find out on the tee, tap <strong>Starting on 10?</strong> on hole 1
          before your first shot. You play 10 to 18, then 1 to 9. Your scorecard still reads 1 to 18.
        </p>
        <p className="small">
          Playing with friends or guests? Tap <strong>Playing With Others?</strong> and go through three short steps:{' '}
          <strong>Who</strong> (up to three friends or guests; friends you played with last are at the top),{' '}
          <strong>Game</strong> (it starts on the game you played last) and <strong>Tees and Strokes</strong>. A friend
          uses their ShotGrade Index; a guest takes a name and the index they tell you. The games:
        </p>
        <ul className="small">
          <li>
            <strong>Match Play</strong> (100%): the low handicap plays off zero; the others get the difference.
          </li>
          <li>
            <strong>Stroke Play</strong> (95%): everyone plays off 95% of their Course Handicap.
          </li>
          <li>
            <strong>Skins</strong> (coming soon, 100%): everyone plays off their full Course Handicap.
          </li>
          <li>
            <strong>Four-Ball Match</strong> (coming soon, 90%): two vs. two, best ball, then off the low handicap.
          </li>
        </ul>
        <p className="small">
          You can change the percentage if your group plays it differently. ShotGrade shows each golfer's strokes
          before you tee off. On the course, each hole shows who gets a stroke there (<strong>●</strong> marks yours),
          and the round report keeps a <strong>Playing With</strong> table. Strokes go on the hardest holes first, so
          the course needs its rating and slope, plus hole handicaps for hole-by-hole strokes. You still record only
          your own shots.
        </p>
      </Section>

      <Section id="howto-live-match" title="Live Match">
        <p className="small">
          Playing a match against one friend? Pick them under <strong>Playing With Others?</strong>, choose{' '}
          <strong>Match Play</strong>, and leave <strong>Live Scoreboard</strong> on. Your friend sees the invite on
          their Home screen, checks the strokes, and taps <strong>Accept and Tee Off</strong>.
        </p>
        <p className="small">
          You each grade your own shots as usual. When either of you finishes a hole, its score goes to the match
          scoreboard on both phones (with no signal it waits and goes when you have some). The bar at the top of each
          hole shows where the match stands; tap it for the full board, hole by hole, with handicap strokes marked.
        </p>
        <p className="small">
          Whoever sets up a live game picks the starting hole for everyone. They can still switch between 1 and 10 until they
          grade their first shot or anyone finishes a hole. Switching needs signal, and the other phones follow.
        </p>
        <p className="small">
          When the match is over, the <strong>Why You Won</strong> card compares both golfers' grades: which part of
          the game decided it, where the loser gave strokes away, and the holes that swung it. Accepting a match
          shares that round's grades with your opponent for this card. Score only, no money.
        </p>
      </Section>

      <Section id="howto-live-stroke" title="Live Stroke Play">
        <p className="small">
          Playing stroke play with one to three friends? Pick them under <strong>Playing With Others?</strong>, choose{' '}
          <strong>Stroke Play</strong>, and leave <strong>Live Leaderboard</strong> on. Each friend gets an invite on their
          Home screen. The game starts as soon as one of them accepts, and the others can still join after it starts.
        </p>
        <p className="small">
          Everyone plays off 95% of their Course Handicap, with strokes on the hardest holes. As each golfer finishes a hole,
          the leaderboard on every phone updates, net to par with how many holes each golfer has played. The bar at the top of each
          hole shows where you stand; tap it for the full leaderboard and scorecard. Lowest net total wins.
        </p>
        <p className="small">
          After the round, a card compares your grades with the winner's (or, if you won, the runner-up's): where the strokes went,
          and the holes with the biggest gap. Everyone in the game needs to be a ShotGrade friend of the golfer who starts it.
          Guests can still be in your group for strokes, without the live leaderboard. If you need to stop, <strong>Leave game</strong>{' '}
          lets the others play on.
        </p>
      </Section>

      <Section id="howto-account" title="Your Account">
        <p className="small">
          <strong>Settings › Account</strong> shows who you're signed in as, lets you change the name ShotGrade greets you
          with, and shows when your rounds last backed up. <strong>Sign out</strong> keeps your rounds on the phone;
          sign in again to open them.
        </p>
        <p className="small">
          <strong>Delete My Account</strong>, at the bottom of that screen, permanently deletes your sign-in and everything
          stored with it: your rounds and shot grades, courses, friends, shared index and live games, plus the rounds on
          that phone. It can't be undone, so export any round you want to keep from its report first. To come back later,
          you'll need a new invite.
        </p>
      </Section>

      <Section id="howto-grading" title="Grading Guide">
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
      </Section>

      <Section id="howto-feedback" title="Send Feedback">
        <p className="small">
          Have an idea, or did something not work? Go to <strong>Settings › Send Feedback</strong>, write it down and tap{' '}
          <strong>Send Feedback</strong>. You need to be signed in and have a signal. Your name and email go with it, so we
          can write back.
        </p>
      </Section>

      <Section id="howto-privacy" title="Privacy">
        <p className="small">
          No ads, no tracking, and we don't sell your information. Friends see only what you choose to share, plus the rounds
          you play in a live game with them. The <a className="text-link" href={PRIVACY_HASH}>Privacy Policy</a> has the details; it's also in{' '}
          <strong>Settings › Help &amp; Guides</strong>.
        </p>
      </Section>

      <button className="btn primary big" onClick={onOpenApp}>
        Open ShotGrade
      </button>
    </div>
  )
}
