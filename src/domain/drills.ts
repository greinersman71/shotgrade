/**
 * The practice drill list. Practice only ever recommends drills from here, so every piece of
 * advice in the app has been read and approved by a person. Edit the words here and nowhere else.
 */
export type PracticeArea = 'T' | 'A' | 'S' | 'P'

/** What keeps going wrong in an area, from the miss reasons on C and D shots ('lag': three-putts). */
export type Pattern = 'lag' | 'short' | 'long' | 'direction' | 'contact' | 'decision' | 'general'

export interface Drill {
  id: string
  name: string
  /** Balls to hit (or putts to roll). */
  balls: number
  how: string
  goal: string
}

const list: Drill[] = [
  // Tee shots
  { id: 't-gate', name: 'Start-Line Gate', balls: 10, how: 'Stand two alignment sticks about 10 feet in front of you, a driver length apart. Start every drive between them.', goal: '7 of 10 through the gate' },
  { id: 't-fairway', name: 'Make a Fairway', balls: 12, how: 'Pick two markers on the range about 30 yards apart. That is your fairway. Step away and go through your routine before each ball.', goal: '8 of 12 in the fairway' },
  { id: 't-center', name: 'Find the Center', balls: 10, how: 'Spray foot powder on the driver face, or use impact tape. Look at the mark after each ball and wipe it clean.', goal: '7 of 10 near the center' },
  { id: 't-smooth', name: 'Smooth, Then Full', balls: 12, how: 'Hit one drive at three-quarter speed, then one at full speed. Keep the same balance on both.', goal: '9 of 12 hit solidly' },
  { id: 't-choice', name: 'Driver or Not?', balls: 12, how: 'Picture a tight hole you know. Choose the club and target that keep you out of the worst trouble, then hit it. Use a new hole every 3 balls.', goal: '9 of 12 where you could play the next shot' },
  { id: 't-test', name: 'Nine Tee Shots', balls: 9, how: 'Play nine tee shots from your home course, changing clubs as you would there. Use your full routine and grade each one A to D.', goal: '6 of 9 graded A or B' },
  // Approach shots
  { id: 'a-towel', name: 'Towel Behind the Ball', balls: 12, how: 'Lay a towel a few inches behind the ball. Use a mid iron and miss the towel.', goal: '9 of 12 without touching the towel' },
  { id: 'a-more-club', name: 'One More Club', balls: 15, how: 'Pick a target. Take one more club than you want to, and swing easy. Change targets every 3 balls.', goal: '10 of 15 pin-high or past' },
  { id: 'a-under-flag', name: 'Keep It Under the Flag', balls: 15, how: 'Pick a flag. Choose the club that gets there with a good swing, not a perfect one, and never fly it past the flag. Change flags every 3 balls.', goal: '10 of 15 on target and not past the flag' },
  { id: 'a-start-line', name: 'Start It on Line', balls: 12, how: 'Lay one alignment stick along your toes and stand another about 10 feet ahead on your target line. Start each ball at the far stick.', goal: '8 of 12 start at the stick' },
  { id: 'a-edges', name: 'Left Edge, Right Edge', balls: 15, how: 'Pick a green. Aim one ball at the left edge, the next at the right edge, and the third at the middle. Then start again.', goal: '9 of 15 finish on the side you picked' },
  { id: 'a-half', name: 'Half Swing, Full Swing', balls: 12, how: 'Hit one ball with a half swing, then one with a full swing. Brush the ground just after the ball each time.', goal: '9 of 12 hit solidly' },
  { id: 'a-middle', name: 'Middle of the Green', balls: 15, how: 'Imagine a flag tucked next to trouble. Say the safe target out loud, then hit to that instead. Change targets every 3 balls.', goal: '10 of 15 on the green' },
  { id: 'a-three', name: 'Three Targets', balls: 15, how: 'Pick a short, a middle and a long target. Hit one ball to each, then start again. Never hit the same club twice in a row.', goal: '9 of 15 on target' },
  { id: 'a-test', name: 'Nine-Shot Test', balls: 9, how: 'A new club and target every ball, with your full routine. Grade each one A to D, like on the course.', goal: '6 of 9 graded A or B' },
  // Short game
  { id: 's-ladder', name: 'Landing Spot Ladder', balls: 20, how: 'Put towels down at 3, 6, 9 and 12 paces. Land 5 chips on or next to each one.', goal: '12 of 20 on the spot' },
  { id: 's-past', name: 'Get It to the Hole', balls: 12, how: 'Chip to a hole from three different spots. Every ball has to reach the hole.', goal: '9 of 12 reach the hole, none more than 6 feet past' },
  { id: 's-three-clubs', name: 'One Spot, Three Clubs', balls: 15, how: 'Pick one landing spot. Hit 5 chips each with three clubs, such as a sand wedge, a pitching wedge and a 9-iron, and see how far each rolls out.', goal: '10 of 15 land on the spot' },
  { id: 's-gate', name: 'Chip Through the Gate', balls: 12, how: 'Set two tees a few feet in front of the ball, about two club heads apart. Chip through them to a hole.', goal: '9 of 12 through the gate' },
  { id: 's-brush', name: 'Brush the Grass', balls: 12, how: 'Lay a towel about a foot behind the ball. Keep your weight on your front foot and brush the grass under the ball without touching the towel.', goal: '9 of 12 clean' },
  { id: 's-test', name: 'Up and Down', balls: 9, how: 'Drop a ball in 9 different spots around the green. Chip it, then putt it out.', goal: '4 of 9 up and down' },
  // Putting
  { id: 'p-gate', name: 'Putt Through the Gate', balls: 15, how: 'Find a straight 4-foot putt. Set two tees just wider than your putter head and stroke through them.', goal: '12 of 15 made' },
  { id: 'p-clock', name: 'Around the Clock', balls: 12, how: 'Put balls on four sides of the hole, 4 feet away. Go around three times.', goal: '10 of 12 made' },
  { id: 'p-ladder', name: 'Lag Ladder', balls: 12, how: 'Putt from 20, 30 and 40 feet, changing distance every ball.', goal: '9 of 12 stop within 3 feet' },
  { id: 'p-past', name: 'Give It a Chance', balls: 12, how: 'Putt from 10 to 15 feet, from a new spot each time. Every putt has to reach the hole.', goal: '9 of 12 reach the hole, none more than 2 feet past' },
  { id: 'p-read', name: 'Call the Break', balls: 12, how: 'Pick a breaking putt of about 10 feet. Say how much it will break, putt it, then check your call. Use a new putt every time.', goal: '8 of 12 called right' },
  { id: 'p-test', name: 'Nine Holes, 18 Putts', balls: 9, how: 'Play 9 holes on the practice green, starting 10 to 40 feet away. Putt every ball out.', goal: '18 putts or fewer' },
]

export const DRILLS: Record<string, Drill> = Object.fromEntries(list.map((d) => [d.id, d]))

/** The last drill in every routine: a scored test that feels like the course. */
export const TEST: Record<PracticeArea, string> = { T: 't-test', A: 'a-test', S: 's-test', P: 'p-test' }

/** Two drills for each area and pattern: a warm-up, then the main one. The area's test always follows. */
export const ROUTINES: Record<PracticeArea, Partial<Record<Pattern, [string, string]>> & { general: [string, string] }> = {
  T: {
    direction: ['t-gate', 't-fairway'],
    contact: ['t-center', 't-smooth'],
    // A drive that comes up short is nearly always a strike problem.
    short: ['t-center', 't-smooth'],
    long: ['t-fairway', 't-choice'],
    decision: ['t-fairway', 't-choice'],
    general: ['t-center', 't-fairway'],
  },
  A: {
    short: ['a-towel', 'a-more-club'],
    long: ['a-half', 'a-under-flag'],
    direction: ['a-start-line', 'a-edges'],
    contact: ['a-towel', 'a-half'],
    decision: ['a-three', 'a-middle'],
    general: ['a-towel', 'a-three'],
  },
  S: {
    short: ['s-past', 's-ladder'],
    long: ['s-ladder', 's-three-clubs'],
    direction: ['s-gate', 's-ladder'],
    contact: ['s-brush', 's-ladder'],
    decision: ['s-ladder', 's-three-clubs'],
    general: ['s-brush', 's-ladder'],
  },
  P: {
    lag: ['p-past', 'p-ladder'],
    short: ['p-past', 'p-ladder'],
    long: ['p-ladder', 'p-past'],
    direction: ['p-gate', 'p-clock'],
    contact: ['p-gate', 'p-ladder'],
    decision: ['p-read', 'p-clock'],
    general: ['p-gate', 'p-ladder'],
  },
}
