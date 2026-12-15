import type { Round } from '../domain/types'
import { eventCode } from '../domain/codes'
import { holeScore, putts } from '../domain/holeLogic'

export function download(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function roundJson(r: Round): string {
  return JSON.stringify({ format: 'shotgrade.round', version: 1, round: r }, null, 2)
}

export function roundCsv(r: Round): string {
  const rows = [['date', 'course', 'tee', 'hole', 'par', 'seq', 'code', 'kind', 'category', 'grade', 'miss', 'penalty_strokes', 'hole_score', 'hole_putts', 'fairway', 'gir']]
  for (const h of r.holes) {
    h.events.forEach((e, i) => {
      rows.push([
        r.date, r.course.name, r.course.tee, String(h.number), String(h.par), String(i + 1), eventCode(e), e.kind,
        e.kind === 'shot' ? e.category : '', e.kind === 'shot' ? e.grade : '', e.kind === 'shot' ? (e.miss ?? '') : '',
        e.kind === 'penalty' ? String(e.strokes) : '', String(holeScore(h)), String(putts(h)), h.fairway, h.gir,
      ])
    })
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')
}

export function parseRoundJson(text: string): Round {
  const o = JSON.parse(text)
  const r = o?.format === 'shotgrade.round' ? o.round : o
  if (!r?.id || !Array.isArray(r?.holes) || !r?.course) throw new Error('Not a ShotGrade round file')
  return r as Round
}
