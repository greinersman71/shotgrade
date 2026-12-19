import { saveSettings, type Settings } from '../data/db'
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
      <h2>Course lookup</h2>
      <p className="muted small">
        Search courses by name using{' '}
        <a href="https://golfcourseapi.com/" target="_blank" rel="noreferrer">
          GolfCourseAPI
        </a>
        . Sign up free with your email, then paste your API key here. It stays on this device.
      </p>
      <label className="field">
        API key
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste your key"
          defaultValue={settings.courseApiKey ?? ''}
          onChange={(e) => saveSettings({ ...settings, courseApiKey: e.target.value.trim() || undefined })}
        />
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
      <p className="muted small">Rounds save on this device first, even with no signal. Signed-in golfers also get a private cloud backup. Export rounds from each report.</p>
    </div>
  )
}
