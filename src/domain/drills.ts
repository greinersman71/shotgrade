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
  /** What to use instead, for a drill that needs something most golfers don't carry. */
  noGear?: string
  goal: string
  /** The number in the goal: this many good ones out of `balls`. */
  target: number
  /** What to count, asked when logging a score. */
  ask: string
  /** Scored in total putts, where fewer is better, instead of good balls. */
  putts?: boolean
}

const list: Drill[] = [
  // Tee shots
  { id: 't-gate', name: 'Start-Line Gate', balls: 10, how: 'Stand two alignment sticks about 10 feet in front of you, a driver length apart. Start every drive between them.', noGear: 'Use two headcovers, or pick two marks on the ground to start it between.', goal: '7 of 10 through the gate', target: 7, ask: 'Out of 10 balls, how many went through the gate?' },
  { id: 't-fairway', name: 'Make a Fairway', balls: 12, how: 'Pick two markers on the range about 30 yards apart. That is your fairway. Step away and go through your routine before each ball.', goal: '8 of 12 in the fairway', target: 8, ask: 'Out of 12 balls, how many found your fairway?' },
  { id: 't-center', name: 'Find the Center', balls: 10, how: 'Spray foot powder on the driver face, or use impact tape. Look at the mark after each ball and wipe it clean.', noGear: 'Dry-erase marker on the face works too. With neither, call each hit center, heel or toe by feel.', goal: '7 of 10 near the center', target: 7, ask: 'Out of 10 balls, how many were near the center?' },
  { id: 't-smooth', name: 'Smooth, Then Full', balls: 12, how: 'Hit one drive at three-quarter speed, then one at full speed. Keep the same balance on both.', goal: '9 of 12 hit solidly', target: 9, ask: 'Out of 12 balls, how many did you hit solidly?' },
  { id: 't-choice', name: 'Driver or Not?', balls: 12, how: 'Picture a tight hole you know. Choose the club and target that keep you out of the worst trouble, then hit it. Use a new hole every 3 balls.', goal: '9 of 12 where you could play the next shot', target: 9, ask: 'Out of 12 balls, how many left you a next shot you could play?' },
  { id: 't-test', name: 'Nine Tee Shots', balls: 9, how: 'Play nine tee shots from your home course, changing clubs as you would there. Use your full routine and grade each one A to D.', goal: '6 of 9 graded A or B', target: 6, ask: 'Out of 9 balls, how many did you grade A or B?' },
  // Approach shots
  { id: 'a-towel', name: 'Towel Behind the Ball', balls: 12, how: 'Lay a towel a few inches behind the ball. Use a mid iron and miss the towel.', goal: '9 of 12 without touching the towel', target: 9, ask: 'Out of 12 balls, how many missed the towel?' },
  { id: 'a-more-club', name: 'One More Club', balls: 15, how: 'Pick a target. Take one more club than you want to, and swing easy. Change targets every 3 balls.', goal: '10 of 15 pin-high or past', target: 10, ask: 'Out of 15 balls, how many were pin-high or past?' },
  { id: 'a-under-flag', name: 'Keep It Under the Flag', balls: 15, how: 'Pick a flag. Choose the club that gets there with a good swing, not a perfect one, and never fly it past the flag. Change flags every 3 balls.', goal: '10 of 15 on target and not past the flag', target: 10, ask: 'Out of 15 balls, how many were on target and not past the flag?' },
  { id: 'a-start-line', name: 'Start It on Line', balls: 12, how: 'Lay one alignment stick along your toes and stand another about 10 feet ahead on your target line. Start each ball at the far stick.', noGear: 'Lay a club along your toes, and pick a divot or a discolored patch on your target line as the far stick.', goal: '8 of 12 start at the stick', target: 8, ask: 'Out of 12 balls, how many started at the stick?' },
  { id: 'a-edges', name: 'Left Edge, Right Edge', balls: 15, how: 'Pick a green. Aim one ball at the left edge, the next at the right edge, and the third at the middle. Then start again.', goal: '9 of 15 finish on the side you picked', target: 9, ask: 'Out of 15 balls, how many finished on the side you picked?' },
  { id: 'a-half', name: 'Half Swing, Full Swing', balls: 12, how: 'Hit one ball with a half swing, then one with a full swing. Brush the ground just after the ball each time.', goal: '9 of 12 hit solidly', target: 9, ask: 'Out of 12 balls, how many did you hit solidly?' },
  { id: 'a-middle', name: 'Middle of the Green', balls: 15, how: 'Imagine a flag tucked next to trouble. Say the safe target out loud, then hit to that instead. Change targets every 3 balls.', goal: '10 of 15 on the green', target: 10, ask: 'Out of 15 balls, how many were on the green?' },
  { id: 'a-three', name: 'Three Targets', balls: 15, how: 'Pick a short, a middle and a long target. Hit one ball to each, then start again. Never hit the same club twice in a row.', goal: '9 of 15 on target', target: 9, ask: 'Out of 15 balls, how many were on target?' },
  { id: 'a-test', name: 'Nine-Shot Test', balls: 9, how: 'A new club and target every ball, with your full routine. Grade each one A to D, like on the course.', goal: '6 of 9 graded A or B', target: 6, ask: 'Out of 9 balls, how many did you grade A or B?' },
  // Short game
  { id: 's-ladder', name: 'Landing Spot Ladder', balls: 20, how: 'Put towels down at 3, 6, 9 and 12 paces. Land 5 chips on or next to each one.', noGear: 'Mark the spots with tees or headcovers.', goal: '12 of 20 on the spot', target: 12, ask: 'Out of 20 balls, how many landed on the spot?' },
  { id: 's-past', name: 'Get It to the Hole', balls: 12, how: 'Chip to a hole from three different spots. Every ball has to reach the hole.', goal: '9 of 12 reach the hole, none more than 6 feet past', target: 9, ask: 'Out of 12 balls, how many reached the hole without going more than 6 feet past?' },
  { id: 's-three-clubs', name: 'One Spot, Three Clubs', balls: 15, how: 'Pick one landing spot. Hit 5 chips each with three clubs, such as a sand wedge, a pitching wedge and a 9-iron, and see how far each rolls out.', goal: '10 of 15 land on the spot', target: 10, ask: 'Out of 15 balls, how many landed on the spot?' },
  { id: 's-gate', name: 'Chip Through the Gate', balls: 12, how: 'Set two tees a few feet in front of the ball, about two club heads apart. Chip through them to a hole.', goal: '9 of 12 through the gate', target: 9, ask: 'Out of 12 balls, how many went through the gate?' },
  { id: 's-brush', name: 'Brush the Grass', balls: 12, how: 'Lay a towel about a foot behind the ball. Keep your weight on your front foot and brush the grass under the ball without touching the towel.', goal: '9 of 12 clean', target: 9, ask: 'Out of 12 balls, how many were clean?' },
  { id: 's-test', name: 'Up and Down', balls: 9, how: 'Drop a ball in 9 different spots around the green. Chip it, then putt it out.', goal: '4 of 9 up and down', target: 4, ask: 'Out of 9 balls, how many did you get up and down?' },
  // Putting
  { id: 'p-gate', name: 'Putt Through the Gate', balls: 15, how: 'Find a straight 4-foot putt. Set two tees just wider than your putter head and stroke through them.', goal: '12 of 15 made', target: 12, ask: 'Out of 15 putts, how many did you make?' },
  { id: 'p-clock', name: 'Around the Clock', balls: 12, how: 'Put balls on four sides of the hole, 4 feet away. Go around three times.', goal: '10 of 12 made', target: 10, ask: 'Out of 12 putts, how many did you make?' },
  { id: 'p-ladder', name: 'Lag Ladder', balls: 12, how: 'Putt from 20, 30 and 40 feet, changing distance every ball.', goal: '9 of 12 stop within 3 feet', target: 9, ask: 'Out of 12 putts, how many stopped within 3 feet?' },
  { id: 'p-past', name: 'Give It a Chance', balls: 12, how: 'Putt from 10 to 15 feet, from a new spot each time. Every putt has to reach the hole.', goal: '9 of 12 reach the hole, none more than 2 feet past', target: 9, ask: 'Out of 12 putts, how many reached the hole without going more than 2 feet past?' },
  { id: 'p-read', name: 'Call the Break', balls: 12, how: 'Pick a breaking putt of about 10 feet. Say how much it will break, putt it, then check your call. Use a new putt every time.', goal: '8 of 12 called right', target: 8, ask: 'Out of 12 putts, how many breaks did you call right?' },
  { id: 'p-test', name: 'Nine Holes, 18 Putts', balls: 9, how: 'Play 9 holes on the practice green, starting 10 to 40 feet away. Putt every ball out.', goal: '18 putts or fewer', target: 18, ask: 'How many putts did you take over 9 holes?', putts: true },
]

/** The part of the game a drill is for; every id starts with it. */
export const areaOf = (d: Drill) => d.id[0].toUpperCase() as PracticeArea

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

/**
 * What Swap This Drill offers besides the routine's own two: the area's other drills, closest match to the
 * miss first. Tests are never offered or swapped, so their scores stay comparable.
 */
export const OTHERS: Record<PracticeArea, Partial<Record<Pattern, string[]>> & { general: string[] }> = {
  T: {
    direction: ['t-center', 't-smooth', 't-choice'],
    contact: ['t-fairway', 't-gate', 't-choice'],
    short: ['t-fairway', 't-gate', 't-choice'],
    long: ['t-smooth', 't-center', 't-gate'],
    decision: ['t-smooth', 't-gate', 't-center'],
    general: ['t-smooth', 't-gate', 't-choice'],
  },
  A: {
    short: ['a-half', 'a-three', 'a-middle'],
    long: ['a-three', 'a-middle', 'a-towel'],
    direction: ['a-three', 'a-middle', 'a-half'],
    contact: ['a-more-club', 'a-three', 'a-edges'],
    decision: ['a-edges', 'a-under-flag', 'a-more-club'],
    general: ['a-half', 'a-middle', 'a-edges'],
  },
  S: {
    short: ['s-three-clubs', 's-brush', 's-gate'],
    long: ['s-past', 's-brush', 's-gate'],
    direction: ['s-brush', 's-three-clubs', 's-past'],
    contact: ['s-gate', 's-past', 's-three-clubs'],
    decision: ['s-past', 's-gate', 's-brush'],
    general: ['s-past', 's-three-clubs', 's-gate'],
  },
  P: {
    lag: ['p-read', 'p-clock', 'p-gate'],
    short: ['p-read', 'p-clock', 'p-gate'],
    long: ['p-read', 'p-clock', 'p-gate'],
    direction: ['p-read', 'p-past', 'p-ladder'],
    contact: ['p-clock', 'p-past', 'p-read'],
    decision: ['p-past', 'p-ladder', 'p-gate'],
    general: ['p-clock', 'p-past', 'p-read'],
  },
}
