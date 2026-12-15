export const TAGLINE = 'Every shot tells a story.'
export const MISSION =
  'Help golfers understand why they score what they score, distinguish execution from outcome, and focus their improvement efforts where they matter most.'
export const PRINCIPLES = [
  'Simple on the course.',
  'Powerful off the course.',
  'Measure what you can control.',
  'Turn insight into improvement.',
]

/** Brand standard: lead every ShotGrade surface with name, tagline, mission and principles. */
export function BrandBlock({ compact = false }: { compact?: boolean }) {
  return (
    <header className="brand">
      <div className="brand-name">ShotGrade</div>
      <div className="brand-tag">{TAGLINE}</div>
      {!compact && (
        <>
          <p className="brand-mission">{MISSION}</p>
          <ul className="brand-principles">
            {PRINCIPLES.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
    </header>
  )
}
