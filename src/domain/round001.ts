import type { CourseSnapshot, HoleRecord, Round } from './types'
import { RUBRIC_VERSION } from './types'
import { parseSequence } from './codes'

/** Raleigh Golf Association, Blue tees, from Gary's scorecard (Round 001). Hole yardages not yet captured. */
export const RGA_BLUE: CourseSnapshot = {
  id: 'preset-rga-blue',
  name: 'Raleigh Golf Association',
  tee: 'Blue',
  rating: 67.5,
  slope: 119,
  yards: 5862,
  source: 'preset',
  version: 1,
  holes: [4, 4, 3, 5, 4, 5, 3, 4, 4, 3, 5, 5, 4, 3, 4, 4, 3, 4].map((par, i) => ({
    number: i + 1,
    par: par as 3 | 4 | 5,
  })),
}

/**
 * Round 001 shot-level audit (corrected): hole 7 TCS -> ACS confirmed; hole 8 ABR -> ACR provisional.
 * Source: ShotGrade Round 001 report, page 3.
 */
export const ROUND_001_SEQUENCES: string[] = [
  'TB ACL SCL PB PA',
  'TA AA PA PA',
  'ACS SC PC PA',
  'TB ADX +1 AC SB PB PA',
  'TCL ADS SA PA PA',
  'TA AB SA PA PA',
  'ACS SA PB PA',
  'TA ACR SA PB PA',
  'TA AA PA PA',
  'ADL RD SB PC PA',
  'TA ADL RA ADO ADF SB PA',
  'TA ADX +1 AD SD PC PA',
  'TB AD SD SC PB PA',
  'AB PA PA',
  'TA AB PB PA',
  'TA AD SD PC PA',
  'ACS SA PC PA',
  'TDL RA ACL SDS PA PA',
]

/** Greens hit, as marked on the paper card (4 of 18). */
export const ROUND_001_GIR = [2, 9, 14, 15]

export function buildRound001(): Round {
  const holes: HoleRecord[] = RGA_BLUE.holes.map((h, i) => {
    return {
      number: h.number,
      par: h.par,
      events: parseSequence(ROUND_001_SEQUENCES[i]),
      // Per-hole fairway results were not transcribed; totals were 9 of 13.
      fairway: h.par === 3 ? 'na' : 'unknown',
      gir: ROUND_001_GIR.includes(h.number) ? 'yes' : 'no',
      completed: true,
    }
  })
  const at = '2026-12-11T20:00:00.000Z'
  return {
    id: 'round-001',
    createdAt: at,
    updatedAt: at,
    date: '2026-12-11',
    course: RGA_BLUE,
    holeCount: 18,
    conditions: { temperature: 'Mid-40s °F', wind: 'Gusts to 20 mph', notes: 'Recorded on paper; imported.' },
    rubricVersion: 'v0-paper-pilot',
    status: 'complete',
    currentHole: 18,
    holes,
  }
}

export { RUBRIC_VERSION }
