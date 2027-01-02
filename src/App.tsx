import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, DEFAULT_SETTINGS, normalizeSettings, requestPersistentStorage } from './data/db'
import { AllRounds, Home } from './ui/Home'
import { NewRound } from './ui/NewRound'
import { Play } from './ui/Play'
import { Report } from './ui/Report'
import { Trends } from './ui/Trends'
import { Practice, PracticeRoutine } from './ui/Practice'
import { DrillView, PracticeHistory } from './ui/PracticeHistory'
import { SettingsView } from './ui/SettingsView'
import { Golfers } from './ui/Golfers'
import { HowTo } from './ui/HowTo'
import { IndexView } from './ui/IndexView'
import { IndexGuide } from './ui/IndexGuide'
import { CourseDetails } from './ui/CourseDetails'
import { Walkthrough, walkthroughSeen } from './ui/Walkthrough'
import { HOW_TO_HASH } from './ui/tutorial'
import { Privacy, PRIVACY_HASH } from './ui/Privacy'
import { SampleRound, SAMPLE_HASH } from './ui/SampleRound'
import { Welcome } from './ui/Welcome'
import { CardJoin, CardWelcome } from './ui/CardJoin'
import { cardCode, cardHash } from './data/card'
import type { PracticeArea } from './domain/drills'
import { cloud, supabaseApi, useSession, useSignedIn } from './data/cloud'
import { needsAccountStep } from './data/sync'
import { startAutoSync } from './data/syncRunner'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { Friends, FriendRoundView, FriendView } from './ui/Friends'
import { IndexSnapshotSync } from './ui/IndexSnapshotSync'
import { MatchInvite, MatchScoreSync, MatchView } from './ui/Match'

export type SettingsSection = 'account' | 'miss' | 'help' | 'feedback' | 'data'

export type View =
  | { name: 'home' }
  | { name: 'new' }
  | { name: 'play'; roundId: string }
  | { name: 'report'; roundId: string; back?: View }
  | { name: 'rounds' }
  | { name: 'trends' }
  /** `logged` is the practice just recorded, so it can be undone. */
  | { name: 'practice'; logged?: string }
  | { name: 'practice-routine'; minutes?: 30 | 60 }
  | { name: 'practice-history'; tab: 'drills' | 'plans'; area?: PracticeArea }
  | { name: 'drill'; drillId: string; back: View }
  | { name: 'settings'; section?: SettingsSection }
  | { name: 'golfers' }
  | { name: 'index' }
  | { name: 'index-guide'; back: View }
  | { name: 'course-details'; courseId: string; back: View }
  | { name: 'friends' }
  | { name: 'friend'; friendId: string }
  | { name: 'friend-round'; friendId: string; roundId: string }
  | { name: 'match'; matchId: string; roundId?: string }
  | { name: 'match-invite'; matchId: string }

const KEY = 'shotgrade.view'

/** Pages with their own public address, which open without signing in. */
type PublicPage = 'how-to' | 'privacy' | 'sample'
const publicPage = (hash: string): PublicPage | null =>
  hash === HOW_TO_HASH ? 'how-to' : hash === PRIVACY_HASH ? 'privacy' : hash === SAMPLE_HASH ? 'sample' : null

function initialView(): View {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (v?.name) return v
  } catch {
    /* ignore */
  }
  return { name: 'home' }
}

export default function App() {
  const [view, setView] = useState<View>(initialView)
  const settings = normalizeSettings(useLiveQuery(() => db.settings.get('me'), []) ?? DEFAULT_SETTINGS)

  const [page, setPage] = useState(() => publicPage(location.hash))
  /** The policy was opened from the How-To Guide, so Back returns there. */
  const [fromGuide, setFromGuide] = useState(false)
  /** The code from a scanned ShotGrade card. Kept while the golfer looks at a public page, so Back returns to signing up. */
  const [card, setCard] = useState(() => cardCode(location.hash))
  /** Just signed up from a card: show how to install the app first. */
  const [joined, setJoined] = useState(false)
  const [tour, setTour] = useState(() => !walkthroughSeen())
  useEffect(() => {
    const onHash = (e: HashChangeEvent) => {
      setPage(publicPage(location.hash))
      setCard((c) => cardCode(location.hash) ?? c)
      setFromGuide(publicPage(new URL(e.oldURL).hash) === 'how-to')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const session = useSession()
  const userId = session?.user.id
  const signedIn = useSignedIn()
  const [signingIn, setSigningIn] = useState(false)
  /** Set while signed out, so the next sign-in starts on Home, or on Account if this device's rounds need a decision. */
  const wasOut = useRef(false)
  useEffect(() => {
    if (!signedIn) {
      wasOut.current = true
      setView({ name: 'home' })
      return
    }
    setSigningIn(false)
    if (card) {
      // Signed up from a card, or already had an account and scanned one: either way the card has done its job.
      setJoined(wasOut.current)
      setCard(null)
      if (cardCode(location.hash)) history.replaceState(null, '', location.pathname + location.search)
    }
    if (!wasOut.current || !userId) return
    wasOut.current = false
    void needsAccountStep(userId).then((yes) => {
      if (yes) setView({ name: 'settings', section: 'account' })
    })
  }, [signedIn, userId, card])

  useEffect(() => {
    requestPersistentStorage()
  }, [])
  // While signed in, keep rounds in sync with the cloud.
  useEffect(() => {
    if (!cloud || !userId) return
    return startAutoSync(supabaseApi(cloud), userId)
  }, [userId])
  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(view))
    window.scrollTo(0, 0)
  }, [view])

  const framed = typeof window !== 'undefined' && window.top !== window.self
  return (
    <>
      {framed && <div className="preview-banner">Preview build. Rounds save in this browser only; export and print are off here.</div>}
      {page === 'how-to' ? (
        <HowTo onOpenApp={openApp} />
      ) : page === 'privacy' ? (
        <Privacy onBack={() => (fromGuide ? (location.hash = HOW_TO_HASH) : openApp())} />
      ) : page === 'sample' ? (
        <SampleRound
          onBack={openApp}
          onSignIn={
            signedIn
              ? undefined
              : () => {
                  setSigningIn(true)
                  openApp()
                }
          }
        />
      ) : !signedIn && card ? (
        <CardJoin
          code={card}
          onSignIn={() => {
            setCard(null)
            setSigningIn(true)
            history.replaceState(null, '', location.pathname + location.search)
          }}
        />
      ) : signedIn && joined ? (
        <CardWelcome onDone={() => setJoined(false)} />
      ) : !signedIn ? (
        <Welcome signingIn={signingIn} setSigningIn={setSigningIn} />
      ) : (
        <ErrorBoundary
          key={JSON.stringify(view)}
          fallback={
            <div className="page">
              <p>This screen couldn't be shown. Your rounds are safe on this device.</p>
              <button className="btn primary wide" onClick={() => setView({ name: 'home' })}>
                Back to Home
              </button>
            </div>
          }
        >
          {screen()}
        </ErrorBoundary>
      )}
      {userId && <IndexSnapshotSync userId={userId} />}
      {userId && <MatchScoreSync userId={userId} />}
      {tour && !page && signedIn && !joined && !card && <Walkthrough onClose={() => setTour(false)} />}
    </>
  )

  function openApp() {
    history.replaceState(null, '', location.pathname + location.search + (card && !signedIn ? cardHash(card) : ''))
    setPage(null)
    window.scrollTo(0, 0)
  }

  function screen() {
  switch (view.name) {
    case 'home':
      return <Home go={setView} />
    case 'new':
      return <NewRound go={setView} />
    case 'play':
      return <Play roundId={view.roundId} settings={settings} go={setView} />
    case 'report':
      return <Report roundId={view.roundId} back={view.back} go={setView} />
    case 'rounds':
      return <AllRounds go={setView} />
    case 'trends':
      return <Trends go={setView} />
    case 'practice':
      return <Practice logged={view.logged} go={setView} />
    case 'practice-routine':
      return <PracticeRoutine minutes={view.minutes} go={setView} />
    case 'practice-history':
      return <PracticeHistory tab={view.tab} area={view.area} go={setView} />
    case 'drill':
      return <DrillView drillId={view.drillId} back={view.back} go={setView} />
    case 'settings':
      return <SettingsView settings={settings} section={view.section} go={setView} onWalkthrough={() => setTour(true)} />
    case 'golfers':
      return <Golfers go={setView} />
    case 'index':
      return <IndexView go={setView} />
    case 'index-guide':
      return <IndexGuide back={view.back} go={setView} />
    case 'course-details':
      return <CourseDetails courseId={view.courseId} back={view.back} go={setView} />
    case 'friends':
      return <Friends go={setView} />
    case 'friend':
      return <FriendView friendId={view.friendId} go={setView} />
    case 'friend-round':
      return <FriendRoundView friendId={view.friendId} roundId={view.roundId} go={setView} />
    case 'match':
      return <MatchView matchId={view.matchId} roundId={view.roundId} go={setView} />
    case 'match-invite':
      return <MatchInvite matchId={view.matchId} go={setView} />
    default:
      // A screen this version no longer has, remembered from before an update.
      return <Home go={setView} />
  }
  }
}
