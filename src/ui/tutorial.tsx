import type { ReactNode } from 'react'
import { TAGLINE } from './Brand'

/**
 * YouTube video id for the optional how-to video (the part after "v=" or "youtu.be/").
 * Leave empty to hide the video. An unlisted upload works.
 */
export const TUTORIAL_VIDEO_ID = ''

/** Path of the public How-To Guide, relative to the app's URL. */
export const HOW_TO_HASH = '#/how-to'

export interface TutorialStep {
  id: string
  title: string
  body: ReactNode
  art: ReactNode
}

/** The steps shared by the first-run walkthrough and the How-To Guide. */
export const STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    title: 'ShotGrade',
    body: (
      <>
        <p className="tut-tag">{TAGLINE}</p>
        <p>
          After every shot, give it a grade from <strong>A</strong> to <strong>D</strong> for how well you
          executed the shot you meant to hit. It takes about two seconds. After the round, ShotGrade shows you
          why you scored what you scored.
        </p>
      </>
    ),
    art: <div className="tut-pmi">PLAY. MEASURE. IMPROVE.</div>,
  },
  {
    id: 'start',
    title: 'Start a Round',
    body: (
      <>
        <p>
          Tap <strong>Start a Round</strong>. Your last three courses are listed, with the one you played last and
          its tees already picked, so on your own it's just <strong>Tee Off</strong>.
        </p>
        <p>
          New course? <strong>Find a Course</strong> looks it up. Sent off the back nine? Change the starting hole to 10. Playing with friends or guests? Tap{' '}
          <strong>Playing With Others?</strong> for strokes, a game and a live scoreboard.
        </p>
      </>
    ),
    art: <StartArt />,
  },
  {
    id: 'grade',
    title: 'Grade Each Shot',
    body: (
      <>
        <p>
          ShotGrade picks the shot type for you: <strong>T</strong>ee, <strong>A</strong>pproach,{' '}
          <strong>S</strong>hort game, <strong>R</strong>ecovery or <strong>P</strong>utt. Change it with one tap
          if it guessed wrong.
        </p>
        <p>
          Then tap the grade right after the shot. <strong>A</strong> and <strong>B</strong> save instantly.
          Grade the execution against your intent, not just where the ball ended up.
        </p>
      </>
    ),
    art: <GradeArt />,
  },
  {
    id: 'miss',
    title: 'Add a Miss',
    body: (
      <>
        <p>
          On a <strong>C</strong> or <strong>D</strong>, ShotGrade asks why: left, right, short, long, fat,
          thin, penalty or a bad decision. Tap one, or skip it and keep playing.
        </p>
        <p>Tap any shot chip later to change its grade or reason, or delete it.</p>
      </>
    ),
    art: <MissArt />,
  },
  {
    id: 'hole',
    title: 'Finish the Hole',
    body: (
      <>
        <p>
          When you hole out, tap <strong>Finish hole</strong>. In the review that opens, tap <strong>Hit</strong>{' '}
          or <strong>Missed</strong> for the fairway. Green in regulation is filled in from your shots, so just
          check it. Then tap <strong>Next hole</strong>. Putts are counted for you.
        </p>
        <p>
          <strong>Undo</strong> removes the last shot. <strong>+1 Penalty</strong> adds a stroke that counts but
          isn't graded.
        </p>
      </>
    ),
    art: <HoleArt />,
  },
  {
    id: 'report',
    title: 'Read Your Report',
    body: (
      <>
        <p>
          After the round, <strong>Potential Score</strong> shows what you could have shot with one better shot on each
          hole where a big mistake hurt, and <strong>Your #1 Priority</strong> names what to fix first. The recap tells
          you in plain words what helped and what cost you. Tap a recap card or a score bar to see{' '}
          <strong>the shots behind it</strong>, and any little <strong>i</strong> for what something means.
        </p>
        <p>
          <strong>Trends</strong> compares your last 5, 10 and 20 rounds. Spot a mistake? Tap{' '}
          <strong>Edit</strong> on any report to fix a shot or the round's date.
        </p>
      </>
    ),
    art: <ReportArt />,
  },
  {
    id: 'practice',
    title: 'Practice What Matters',
    body: (
      <>
        <p>
          After three finished 18-hole rounds, tap <strong>Practice</strong> on Home. It picks the one part of your
          game to work on first, shows you why, and gives you a 30 or 60 minute routine with a goal for every drill. Can't do one? Tap <strong>Swap This Drill</strong>.
        </p>
        <p>
          Tap <strong>Log Score</strong> on a drill to watch your scores improve. After three more rounds, Practice shows
          whether your game did too.
        </p>
      </>
    ),
    art: <PracticeArt />,
  },
]

/* Small, non-interactive pictures built from the app's own styles, so they always match the real screens. */

function StartArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="tut-course">
        <strong>Raleigh Golf Association</strong>
        <div className="muted small">Blue tees · Last played Dec 17</div>
      </div>
      <div className="tut-course off">
        <strong>Lochmere Golf Club</strong>
      </div>
      <div className="tut-next">Tee Off</div>
      <div className="tut-outline">Playing With Others?</div>
    </div>
  )
}

function GradeArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="cats">
        {(['T', 'A', 'S', 'R', 'P'] as const).map((c) => (
          <span key={c} className={`cat ${c === 'A' ? 'on' : ''}`}>
            <span className="cat-code">{c}</span>
          </span>
        ))}
      </div>
      <div className="tut-grades">
        {(
          [
            ['A', 'Excellent'],
            ['B', 'Acceptable'],
            ['C', 'Poor'],
            ['D', 'Costly'],
          ] as const
        ).map(([g, n]) => (
          <span key={g} className={`grade g-${g}`}>
            <span className="grade-letter">{g}</span>
            <span className="grade-name">{n}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function MissArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="muted small">Approach · C</div>
      <div className="miss-grid">
        {(
          [
            ['L', 'Left'],
            ['R', 'Right'],
            ['S', 'Short'],
            ['O', 'Long'],
            ['F', 'Fat'],
            ['T', 'Thin'],
          ] as const
        ).map(([m, n]) => (
          <span key={m} className={`miss ${m === 'R' ? 'on' : ''}`}>
            <strong>{m}</strong>
            <span>{n}</span>
          </span>
        ))}
      </div>
      <div className="tut-skip">Skip and save</div>
    </div>
  )
}

function HoleArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="tut-finish">Finish hole</div>
      <div className="tut-arrow">↓</div>
      <div className="tut-sheet">
        <div className="row-between">
          <strong>Hole 4: 4 (E)</strong>
          <span className="muted small">1 putt</span>
        </div>
        <div className="chips">
          <span className="chip g-B">TB</span>
          <span className="chip g-C">ACR</span>
          <span className="chip g-A">SA</span>
          <span className="chip g-A">PA</span>
        </div>
        <div className="tut-yn">
          <span>Fairway</span>
          <span className="tut-pills">
            <span className="tut-pill on">Hit</span>
            <span className="tut-pill">Missed</span>
          </span>
        </div>
        <div className="tut-yn">
          <span>Green in reg.</span>
          <span className="tut-pills">
            <span className="tut-pill">Hit</span>
            <span className="tut-pill on">Missed</span>
          </span>
        </div>
        <div className="tut-next">Next hole ›</div>
      </div>
    </div>
  )
}

function ArtCard({ kind, children }: { kind: string; children: ReactNode }) {
  return (
    <li className={`recap-item opens ${kind}`}>
      <span>{children}</span>
      <span className="index-chev">›</span>
    </li>
  )
}

function ReportArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="eyebrow">Potential Score</div>
      <div className="potential-row tut-potential">
        <div>
          <div className="potential-num was">90</div>
          <div className="muted small">You shot</div>
        </div>
        <div className="potential-arrow">→</div>
        <div>
          <div className="potential-num">82</div>
          <div className="muted small">Could have been</div>
        </div>
      </div>
      <ul className="recap">
        <ArtCard kind="strength">Short game carried the day: 7 of 8 graded A or B.</ArtCard>
        <ArtCard kind="cost">Approaches cost the most: 4 Costly shots, 3 of them short.</ArtCard>
        <ArtCard kind="trend">Back nine was cleaner than the front.</ArtCard>
      </ul>
    </div>
  )
}

function PracticeArt() {
  return (
    <div className="tut-art" aria-hidden="true">
      <div className="eyebrow">Work On This First</div>
      <div className="practice-name">Approach Shots</div>
      <div className="small">
        The most common miss was <strong>short</strong>: 19 of 44.
      </div>
      <div className="drill-goal">
        <strong>One More Club.</strong> Goal: 10 of 15 pin-high or past
      </div>
      <div className="row-between drill-score">
        <span>
          <strong>11 of 15</strong> <span className="goal-met">✓ Goal met</span>
        </span>
        <span className="muted small">Up 2 from last time</span>
      </div>
    </div>
  )
}
