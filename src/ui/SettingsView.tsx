import { useState } from 'react'
import { saveRound, saveSettings, type Settings } from '../data/db'
import { parseRoundJson } from '../data/export'
import { TopBar } from './NewRound'
import type { SettingsSection, View } from '../App'
import { Account } from './Account'
import { Feedback } from './Feedback'
import { HOW_TO_HASH } from './tutorial'
import { PRIVACY_HASH } from './Privacy'
import { cloudConfigured, useIsAdmin, useSession } from '../data/cloud'
import { useDisplayName } from '../data/profile'
import { useSyncStatus } from '../data/syncRunner'

/** One switch: on = ask after C/D shots (skippable), off = never ask; tap any shot to add a reason. */
const asksForMiss = (s: Settings) => s.missMode === 'prompt' || s.missMode === 'required'

const TITLES: Record<SettingsSection, string> = {
  account: 'Account',
  miss: 'Miss Reasons',
  help: 'Help & Guides',
  feedback: 'Send Feedback',
  data: 'Data',
}

/**
 * Settings is a short list of sections; each one opens on its own screen with Back.
 * Friends and Golfers were already their own screens, so their rows go straight there.
 */
export function SettingsView({
  settings,
  section,
  go,
  onWalkthrough,
}: {
  settings: Settings
  section?: SettingsSection
  go: (v: View) => void
  onWalkthrough: () => void
}) {
  if (!section) return <SettingsList settings={settings} go={go} />
  return (
    <div className="page settings">
      <TopBar title={TITLES[section]} large onBack={() => go({ name: 'settings' })} />
      {section === 'account' && <Account />}
      {section === 'miss' && <MissReasons settings={settings} />}
      {section === 'help' && <HelpGuides go={go} onWalkthrough={onWalkthrough} />}
      {section === 'feedback' && <Feedback onSignIn={() => go({ name: 'settings', section: 'account' })} />}
      {section === 'data' && <DataSection />}
    </div>
  )
}

function SettingsList({ settings, go }: { settings: Settings; go: (v: View) => void }) {
  const session = useSession()
  const isAdmin = useIsAdmin(session?.user.id)
  const displayName = useDisplayName(session?.user.id)
  const sync = useSyncStatus().last?.state
  const needsAttention = !!session && (sync === 'needs-claim' || sync === 'other-owner')

  const accountLine = !cloudConfigured
    ? 'Rounds stay on this device'
    : session
      ? [displayName, session.user.email].filter(Boolean).join(' · ')
      : session === null
        ? 'Sign in with the email you joined or were invited with'
        : ''

  const open = (s: SettingsSection) => go({ name: 'settings', section: s })

  return (
    <div className="page settings">
      <TopBar title="Settings" large onBack={() => go({ name: 'home' })} />
      <nav className="settings-list" aria-label="Settings">
        <Row title="Account" line={needsAttention ? 'Needs your attention' : accountLine} alert={needsAttention} onClick={() => open('account')} />
        <Row title="Friends" line="Share your index and rounds" onClick={() => go({ name: 'friends' })} />
        {isAdmin && <Row title="Golfers" line="Invite, search, make free. Admin only" onClick={() => go({ name: 'golfers' })} />}
        <Row
          title="Miss Reasons"
          line={asksForMiss(settings) ? 'Ask after C/D shots' : 'Never ask during play'}
          onClick={() => open('miss')}
        />
        <Row title="Help & Guides" line="Walkthrough, How-To Guide, grading, privacy" onClick={() => open('help')} />
        <Row title="Send Feedback" line="An idea, or something that didn't work" onClick={() => open('feedback')} />
        <Row title="Data" line="Import a round from a file" onClick={() => open('data')} />
      </nav>
    </div>
  )
}

function Row({ title, line, alert = false, onClick }: { title: string; line: string; alert?: boolean; onClick: () => void }) {
  return (
    <button className="settings-row" onClick={onClick}>
      <span className="settings-row-text">
        <span className="settings-row-title">{title}</span>
        {line && <span className={`small ${alert ? 'settings-row-alert' : 'muted'}`}>{line}</span>}
      </span>
      <span className="index-chev" aria-hidden="true">
        ›
      </span>
    </button>
  )
}

function MissReasons({ settings }: { settings: Settings }) {
  const asking = asksForMiss(settings)
  return (
    <>
      <label className="toggle">
        <input
          type="checkbox"
          checked={asking}
          onChange={(e) => saveSettings({ ...settings, missMode: e.target.checked ? 'prompt' : 'optional' })}
        />
        Ask for a Miss Reason After C/D Shots
      </label>
      <p className="muted small">
        {asking
          ? 'After a poor or costly shot, ShotGrade asks why. You can skip it.'
          : 'ShotGrade never asks during play. Tap any recorded shot, of any grade, to add a reason.'}{' '}
        Either way, the end-of-hole review lists C/D shots that still need a reason.
      </p>
      {asking && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.missOnGood}
            onChange={(e) => saveSettings({ ...settings, missOnGood: e.target.checked })}
          />
          Also allow miss reasons on A/B shots (e.g. a good shot that missed right)
        </label>
      )}
    </>
  )
}

function HelpGuides({ go, onWalkthrough }: { go: (v: View) => void; onWalkthrough: () => void }) {
  return (
    <>
      <div className="settings-help">
        <button className="btn outline" onClick={onWalkthrough}>
          Show the Walkthrough
        </button>
        <a className="btn outline" href={HOW_TO_HASH}>
          How-To Guide
        </a>
        <button
          className="btn outline span-2"
          onClick={() => go({ name: 'index-guide', back: { name: 'settings', section: 'help' } })}
        >
          How the ShotGrade Index Works
        </button>
        <a className="btn outline span-2" href={PRIVACY_HASH}>
          Privacy Policy
        </a>
      </div>
      <h2>Grading Guide</h2>
      <p className="small">
        Grade <strong>execution</strong> against the shot you intended, not just where the ball finished.
      </p>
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
    </>
  )
}

function DataSection() {
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const importFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const round = parseRoundJson(await f.text())
      await saveRound(round)
      setImportMsg({ ok: true, text: `Imported ${round.course.name}. It's on Home now.` })
    } catch (e) {
      setImportMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }
  return (
    <>
      <p className="small">
        Restore a round from a file you exported from a report, for example to move it from another device.
      </p>
      <label className="btn outline wide">
        Import Round
        <input
          type="file"
          accept="application/json"
          hidden
          onChange={(e) => {
            importFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      {importMsg && <p className={importMsg.ok ? 'muted small' : 'error small'}>{importMsg.text}</p>}
      <p className="muted small">
        Rounds save on this device first, even with no signal. Signed-in golfers also get a private cloud backup. Export
        rounds from each report.
      </p>
    </>
  )
}
