export const TAGLINE = 'Every shot tells a story'
export const MISSION =
  'Help golfers understand why they score what they score, distinguish execution from outcome, and focus their improvement efforts where they matter most.'
export const PRINCIPLES = [
  'Simple on the course.',
  'Powerful off the course.',
  'Measure what you can control.',
  'Turn insight into improvement.',
]

/**
 * Brand standard: lead every ShotGrade surface with name and tagline. The full block adds
 * the mission, and the four principles when `principles` is set (Home leaves them out to save room).
 */
export function BrandBlock({ compact = false, principles = true }: { compact?: boolean; principles?: boolean }) {
  return (
    <header className="brand">
      <div className="brand-name">ShotGrade</div>
      <div className="brand-tag">{TAGLINE}</div>
      {!compact && (
        <>
          <p className="brand-mission">{MISSION}</p>
          {principles && (
            <ul className="brand-principles">
              {PRINCIPLES.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </header>
  )
}
