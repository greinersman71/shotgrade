import { useState } from 'react'
import { saveRound, saveSettings, type Settings } from '../data/db'
import { parseRoundJson } from '../data/export'
import type { MissMode } from '../domain/types'
import { TopBar } from './NewRound'
import type { View } from '../App'
import { Account } from './Account'
import { HOW_TO_HASH } from './tutorial'

const MODES: { id: MissMode; title: string; desc: string }[] = [
  { id: 'prompt', title: 'Prompt on C/D shots (default)', desc: 'Ask why after a poor or costly shot. You can skip.' },
  { id: 'required', title: 'Required on C/D shots', desc: 'Pick a reason (or Unknown) before the shot saves.' },
  { id: 'optional', title: 'Optional', desc: 'Never asked. Tap any recorded shot to add a reason.' },
  { id: 'off', title: 'Off', desc: 'Record only category and grade.' },
]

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

  return (
    <div className="page">
      <TopBar title="Settings" onBack={() => go({ name: 'home' })} />
      <Account go={go} />
      <h2>How ShotGrade works</h2>
      <div className="settings-help">
        <button className="btn" onClick={onWalkthrough}>
          Show the walkthrough
        </button>
        <a className="btn" href={HOW_TO_HASH}>
          How-to page
        </a>
      </div>
      <h2>Miss reasons</h2>
      <div className="list">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`card selectable ${settings.missMode === m.id ? 'on' : ''}`}
            onClick={() => saveSettings({ ...settings, missMode: m.id })}
          >
            <div className="card-title">{m.title}</div>
            <div className="muted small">{m.desc}</div>
          </button>
        ))}
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.missOnGood}
          onChange={(e) => saveSettings({ ...settings, missOnGood: e.target.checked })}
        />
        Allow miss reasons on A/B shots (e.g. a good shot that missed right)
      </label>
      <h2>Grading guide</h2>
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
