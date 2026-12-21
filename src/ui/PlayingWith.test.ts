import { describe, expect, it } from 'vitest'
import { buildGroup, canPlayLive, EMPTY_DRAFT, liveBlocker, namesText, parseIndex, teeChoices, withCourseTees } from './PlayingWith'
import { RGA_BLUE, RGA_TEES } from '../domain/presets'
import type { GroupPlayer } from '../domain/group'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const mike: GroupPlayer = { id: 'm', name: 'Mike', kind: 'friend', friendId: 'x', index: 12.4, tee: { name: 'White', rating: 65.7, slope: 114, par: 71 } }

describe('setting up a group', () => {
  it('reads typed indexes, including plus handicaps', () => {
    expect(parseIndex('14.2')).toBe(14.2)
    expect(parseIndex(' 8 ')).toBe(8)
    expect(parseIndex('+1.5')).toBe(-1.5)
    expect(parseIndex('12,4')).toBe(12.4)
    expect(parseIndex('abc')).toBeNull()
    expect(parseIndex('60')).toBeNull()
    expect(parseIndex('12.45')).toBeNull()
  })
  it('offers every RGA tee', () => {
    expect(teeChoices(RGA_BLUE, []).map((t) => t.name)).toEqual(['Blue', 'White', 'Gold', 'Red', 'Green'])
    expect(teeChoices(RGA_TEES[1], [])[0]).toEqual({ name: 'White', rating: 65.7, slope: 114, par: 71 })
  })
  it('offers the tees you saved for a looked-up course', () => {
    const blue = { ...RGA_BLUE, id: 'api-1', name: 'Lochmere', source: 'golfcourseapi' as const, sourceId: '77' }
    const white = { ...blue, id: 'api-2', tee: 'White', rating: 66.1, slope: 117 }
    const elsewhere = { ...blue, id: 'api-3', name: 'Other Club', sourceId: '88', tee: 'Gold' }
    expect(teeChoices(blue, [white, elsewhere]).map((t) => t.name)).toEqual(['Blue', 'White'])
  })
  it('saves no group when playing alone or without your index', () => {
    expect(buildGroup(EMPTY_DRAFT, { name: 'Gary', index: 18.2, tee: BLUE })).toBeNull()
    expect(buildGroup({ ...EMPTY_DRAFT, others: [mike] }, { name: 'Gary', index: null, tee: BLUE })).toBeNull()
    const g = buildGroup({ ...EMPTY_DRAFT, others: [mike], myIndex: '18.2' }, { name: 'Gary', index: null, tee: BLUE })!
    expect(g.players.map((p) => [p.name, p.index])).toEqual([['Gary', 18.2], ['Mike', 12.4]])
  })
  it('keeps tees in step when you change course', () => {
    const other = { ...mike, id: 'o', tee: { name: 'Other', rating: 70, slope: 130, par: 71 } }
    const lost = { ...mike, id: 'l', tee: { name: 'Purple', rating: 70, slope: 130, par: 72 } }
    const d = withCourseTees({ ...EMPTY_DRAFT, others: [mike, other, lost] }, [BLUE, { ...mike.tee, rating: 66.0 }], BLUE)
    expect(d.others.map((p) => [p.tee.name, p.tee.rating])).toEqual([['White', 66.0], ['Other', 70], ['Blue', 67.5]])
  })
})

describe('playing live', () => {
  const joe: GroupPlayer = { ...mike, id: 'j', name: 'Joe', friendId: 'y' }
  const guest: GroupPlayer = { ...mike, id: 'g', name: 'Sam', kind: 'guest', friendId: undefined }
  it('plays match play live with one friend, stroke play with up to three', () => {
    expect(canPlayLive({ ...EMPTY_DRAFT, others: [mike] })).toBe(true)
    expect(canPlayLive({ ...EMPTY_DRAFT, others: [mike, joe] })).toBe(false)
    expect(canPlayLive({ ...EMPTY_DRAFT, format: 'stroke', others: [mike, joe] })).toBe(true)
    expect(canPlayLive({ ...EMPTY_DRAFT, format: 'skins', others: [mike] })).toBe(false)
  })
  it('says why a group can’t be live', () => {
    expect(liveBlocker({ ...EMPTY_DRAFT, format: 'stroke', others: [mike, guest] })).toMatch(/every golfer to be a ShotGrade friend/)
    expect(liveBlocker({ ...EMPTY_DRAFT, others: [mike, joe] })).toMatch(/pick Stroke Play/)
    expect(liveBlocker({ ...EMPTY_DRAFT, format: 'skins', others: [mike] })).toBeNull()
    expect(namesText(['Mike', 'Joe', 'Ace'])).toBe('Mike, Joe and Ace')
  })
})
