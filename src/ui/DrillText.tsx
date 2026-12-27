import type { Drill } from '../domain/drills'

/** How to do a drill, a stand-in for any gear it needs, and its goal. */
export const DrillText = ({ drill }: { drill: Drill }) => (
  <>
    <p>{drill.how}</p>
    {drill.noGear && (
      <p className="muted">
        <strong>No Gear?</strong> {drill.noGear}
      </p>
    )}
    <div className="drill-goal">
      <strong>Goal:</strong> {drill.goal}
    </div>
  </>
)
