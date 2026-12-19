import type { CourseSnapshot, HoleDef } from './types'

/**
 * Raleigh Golf Association, 2026 layout, from Gary's scorecard (dated 12/11/26).
 * GolfCourseAPI still has the pre-renovation layout, so ShotGrade keeps its own copy.
 */
const RGA_PAR = [4, 4, 3, 5, 4, 5, 3, 4, 4, 3, 5, 5, 4, 3, 4, 4, 3, 4] as const
/** The card's Hdcp row: men's stroke index for holes 1 to 18. */
export const RGA_STROKE_INDEX = [14, 12, 16, 4, 8, 6, 10, 2, 18, 7, 9, 3, 13, 17, 5, 1, 15, 11]

interface TeeDef {
  tee: string
  rating: number
  slope: number
  yards: number[]
}

const RGA_TEE_DEFS: TeeDef[] = [
  {
    tee: 'Blue',
    rating: 67.5,
    slope: 119,
    yards: [342, 334, 156, 503, 322, 446, 187, 395, 277, 195, 535, 515, 340, 140, 310, 385, 140, 340],
  },
  {
    tee: 'White',
    rating: 65.7,
    slope: 114,
    yards: [329, 306, 142, 448, 305, 407, 170, 339, 264, 180, 505, 460, 330, 130, 285, 375, 130, 315],
  },
  {
    tee: 'Gold',
    rating: 63.4,
    slope: 108,
    yards: [290, 232, 127, 381, 271, 380, 153, 278, 230, 160, 445, 420, 315, 120, 250, 365, 115, 305],
  },
  {
    tee: 'Red',
    rating: 61.9,
    slope: 104,
    yards: [284, 221, 87, 373, 265, 370, 118, 271, 223, 130, 355, 390, 240, 105, 235, 350, 100, 255],
  },
  {
    tee: 'Green',
    rating: 58.4,
    slope: 100,
    yards: [244, 185, 86, 312, 202, 235, 117, 223, 172, 120, 345, 380, 230, 95, 225, 340, 90, 245],
  },
]

function rgaTee(t: TeeDef): CourseSnapshot {
  const holes: HoleDef[] = RGA_PAR.map((par, i) => ({
    number: i + 1,
    par,
    yards: t.yards[i],
    strokeIndex: RGA_STROKE_INDEX[i],
  }))
  return {
    id: `preset-rga-${t.tee.toLowerCase()}`,
    name: 'Raleigh Golf Association',
    tee: t.tee,
    rating: t.rating,
    slope: t.slope,
    yards: t.yards.reduce((n, y) => n + y, 0),
    source: 'preset',
    // v1 (Blue only) had pars alone; v2 adds yardages and stroke index.
    version: 2,
    holes,
  }
}

export const RGA_TEES: CourseSnapshot[] = RGA_TEE_DEFS.map(rgaTee)
export const RGA_BLUE: CourseSnapshot = RGA_TEES[0]

export const PRESETS: CourseSnapshot[] = RGA_TEES
export const presetById = (id: string): CourseSnapshot | undefined => PRESETS.find((p) => p.id === id)

/**
 * A round keeps the course snapshot it was played on. Rounds played on an older preset version
 * get the newer preset when its holes line up, so they pick up yardages and stroke index.
 */
export function upgradePresetSnapshot(course: CourseSnapshot): CourseSnapshot | null {
  if (course.source !== 'preset') return null
  const p = presetById(course.id)
  if (!p || p.version <= course.version) return null
  const same = course.holes.every((h) => p.holes.find((x) => x.number === h.number)?.par === h.par)
  return same ? p : null
}
