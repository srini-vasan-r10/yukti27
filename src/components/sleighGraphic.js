/**
 * YUKTI ’27 — the sleigh silhouette.
 *
 * One drawing, two uses: the Christmas layer renders it inline, and the
 * standalone exports (PNG, full strength) are rendered from the same paths, so
 * the picture on the site and the picture in the exports cannot drift apart.
 *
 * Santa sits in a sleigh on the left, reins running forward to a reindeer that
 * leads on the right. Filled shapes carry the mass, round-capped strokes carry
 * the frame, legs and antlers, so it still reads at 0.3 alpha, roughly 270 px
 * wide, crossing a dark sky.
 */
export const SLEIGH_VIEW_BOX = '0 0 300 100'

// Round-capped strokes: runner, sleigh frame, Santa's arm, antlers, legs, rein.
export const SLEIGH_STROKE = [
  // runner: long skate with a curled front
  { d: 'M12 76 L86 76 Q100 76 103 68 Q105 62 99 60 Q96 59 95 63', w: 5 },
  // rear backrest, rolled top, low enough to sit behind Santa's shoulders
  { d: 'M34 60 L34 44 Q34 37 41 37 L47 37', w: 5 },
  // seat board
  { d: 'M34 60 L82 60', w: 5 },
  // front of the body
  { d: 'M82 60 L82 50 Q82 46 87 46', w: 5 },
  // struts down to the runner
  { d: 'M40 60 L40 76', w: 4 },
  { d: 'M78 60 L78 76', w: 4 },
  // Santa's arm forward, holding the rein
  { d: 'M70 51 L94 44', w: 5.5 },
  // antlers: two beams, each with tines
  { d: 'M203 21 L199 6', w: 4.5 },
  { d: 'M201 13 L193 10', w: 4.5 },
  { d: 'M199 6 L191 4', w: 4.5 },
  { d: 'M207 20 L213 5', w: 4.5 },
  { d: 'M210 12 L218 9', w: 4.5 },
  { d: 'M213 5 L221 3', w: 4.5 },
  // legs, running: front pair reaching, hind pair driving back
  { d: 'M188 56 L199 65 L202 75', w: 5 },
  { d: 'M182 56 L189 68 L185 77', w: 5 },
  { d: 'M158 55 L148 63 L145 73', w: 5 },
  { d: 'M163 56 L158 68 L162 77', w: 5 },
  // tail, short and up
  { d: 'M150 44 Q143 41 143 48', w: 5 },
  // rein, hand to head
  { d: 'M98 44 Q148 55 200 32', w: 3.5 },
]

// Filled shapes: Santa, the reindeer's body, neck, head and ear.
export const SLEIGH_FILL = [
  // Santa: torso
  'M47 60 Q46 48 57 45 Q69 42 73 51 Q75 57 71 60 Z',
  // head
  'M59 32 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0',
  // beard, forward and down off the face
  'M64 34 Q77 37 74 46 Q69 51 63 46 Q60 41 62 36 Z',
  // hat: brim and cone as one outline, so no seam shows between them
  'M56 28 L72 29 L71 22 L50 11 Q47 10 48 14 L55 21 Z',
  // bobble at the tip
  'M43.6 12 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0',
  // hand
  'M92.6 41 a2.6 2.6 0 1 0 5.2 0 a2.6 2.6 0 1 0 -5.2 0',
  // reindeer: body, slim, chest at the shoulder
  'M192 52 Q195 42 186 37 Q176 33 164 35 Q153 38 149 46 Q148 51 152 56 Q159 61 171 60 Q185 58 192 52 Z',
  // neck, slim, up to the head
  'M184 44 Q185 32 195 25 L203 28 Q197 36 193 46 Z',
  // head and muzzle
  'M195 25 Q202 19 210 20 Q217 22 218 27 Q219 31 213 32 L201 31 Q195 30 195 25 Z',
  // ear
  'M199 23 Q195 16 202 16 Q205 19 204 24 Z',
]
