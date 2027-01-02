import type { RoundGroup } from './group'
export type Category = 'T' | 'A' | 'S' | 'R' | 'P'
export type Grade = 'A' | 'B' | 'C' | 'D'
/** L left, R right, S short, O long, F fat, T thin/topped, X penalty, M mental/decision, U unknown */
export type Miss = 'L' | 'R' | 'S' | 'O' | 'F' | 'T' | 'X' | 'M' | 'U'
export type MissMode = 'off' | 'optional' | 'prompt' | 'required'
export type YesNo = 'yes' | 'no' | 'unknown'

export const CATEGORIES: Category[] = ['T', 'A', 'S', 'R', 'P']
export const GRADES: Grade[] = ['A', 'B', 'C', 'D']
export const MISSES: Miss[] = ['L', 'R', 'S', 'O', 'F', 'T', 'X', 'M', 'U']

export const CATEGORY_LABEL: Record<Category, string> = {
  T: 'Tee shot',
  A: 'Approach',
  S: 'Short game',
  R: 'Recovery',
  P: 'Putt',
}
export const GRADE_LABEL: Record<Grade, string> = {
  A: 'Excellent',
  B: 'Acceptable',
  C: 'Poor',
  D: 'Costly',
}
export const MISS_LABEL: Record<Miss, string> = {
  L: 'Left',
  R: 'Right',
  S: 'Short',
  O: 'Long',
  F: 'Fat',
  T: 'Thin',
  X: 'Penalty',
  M: 'Decision',
  U: 'Unknown',
}

export interface HoleDef {
  number: number
  par: 3 | 4 | 5 | 6
  yards?: number
  strokeIndex?: number
}

/** A versioned snapshot of a course layout and tee, so past rounds stay stable. */
export interface CourseSnapshot {
  id: string
  name: string
  tee: string
  rating?: number
  slope?: number
  yards?: number
  source: 'manual' | 'preset' | 'golfcourseapi'
  /** Provider's course id, when looked up. */
  sourceId?: string
  version: number
  holes: HoleDef[]
}

export interface ShotEvent {
  kind: 'shot'
  id: string
  category: Category
  grade: Grade
  miss: Miss | null
  at: string
}

/** Penalty strokes count toward the score but are never graded. */
export interface PenaltyEvent {
  kind: 'penalty'
  id: string
  strokes: number
  at: string
}

export type HoleEvent = ShotEvent | PenaltyEvent

export interface HoleRecord {
  number: number
  par: HoleDef['par']
  events: HoleEvent[]
  /** 'na' on par 3s. */
  fairway: YesNo | 'na'
  gir: YesNo
  completed: boolean
}

export interface Conditions {
  temperature?: string
  wind?: string
  notes?: string
}

export interface Round {
  id: string
  createdAt: string
  updatedAt: string
  date: string
  course: CourseSnapshot
  holeCount: 9 | 18
  /** Set when an 18-hole round goes off the back nine: 10-18, then 1-9. Holes are still stored 1-18. */
  startHole?: 10
  conditions?: Conditions
  rubricVersion: string
  status: 'in_progress' | 'complete'
  currentHole: number
  holes: HoleRecord[]
  /** Who the golfer played with, for strokes. Absent when playing alone. */
  group?: RoundGroup
}

export const RUBRIC_VERSION = 'v1-execution-first'
