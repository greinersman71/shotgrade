import { useState } from 'react'
import { saveRound, saveSettings, type Settings } from '../data/db'
import { parseRoundJson } from '../data/export'
import { TopBar } from './NewRound'
import type { View } from '../App'
import { Account } from './Account'
import { HOW_TO_HASH } from './tutorial'

/** One switch: on = ask after C/D shots (skippable), off = never ask; tap any shot to add a reason. */
const asksForMiss = (s: Settings) => s.missMode === 'prompt' || s.missMode === 'required'

export function SettingsView({
  settings,
  go,
  onWalkthrough,
}: {
  settings: Settings
  go: (v: View) => void
  onWalkthrough: () => void
}) {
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

  const asking = asksForMiss(settings)

  return (
    <div className="page settings">
      <TopBar title="Settings" large onBack={() => go({ name: 'home' })} />
      <Account go={go} />

      <h2>Friends</h2>
      <p className="small">Link up with golfers you play with. Each of you picks what the other sees: your index only, the rounds behind it, or every round.</p>
      <button className="btn outline wide" onClick={() => go({ name: 'friends' })}>
        Friends
      </button>

      <h2>Miss Reasons</h2>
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

      <h2>Help &amp; Guides</h2>
      <div className="settings-help">
        <button className="btn" onClick={onWalkthrough}>
          Show the walkthrough
        </button>
        <a className="btn" href={HOW_TO_HASH}>
          How-To Guide
        </a>
        <button className="btn" onClick={() => go({ name: 'index-guide', back: { name: 'settings' } })}>
          How the ShotGrade Index Works
        </button>
      </div>
      <h3 className="settings-sub">Grading Guide</h3>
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

      <h2>Data</h2>
      <p className="small">
        Restore a round from a file you exported from a report, for example to move it from another device.
      </p>
      <label className="btn">
        Import round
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
      <p className="muted small">Rounds save on this device first, even with no signal. Signed-in golfers also get a private cloud backup. Export rounds from each report.</p>
    </div>
  )
}
