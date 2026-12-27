/**
 * The two floor plans, traced from the TSM signage boards.
 *
 * Coordinates are in the boards' own units: I read each room's rectangle off
 * the printed plan and kept its position, its neighbours and its shape. The
 * printed dimensions are what those rectangles are; nothing is repacked or
 * rearranged. Corridors, staircases and the hatched open areas are drawn where
 * the boards draw them, because that is how you recognise a floor you are
 * standing on.
 *
 * Rooms marked `arena: null` carry no arena yet - the committee has not said
 * which arena runs in which hall, so every one of them is a placeholder.
 */

/**
 * WHICH ROOMS YUKTI ACTUALLY USES. Empty on purpose.
 *
 * Not every room on a TSM board is a YUKTI venue - most are offices, staff
 * rooms and halls the fest never opens. Until the committee sends the real
 * list, no room is marked as used, so the plan renders the building as an
 * inert grey shell with nothing labelled and nothing clickable.
 *
 * When the list arrives: put the room numbers here exactly as the board prints
 * them, and the matching names in ROOM_NAMES below. Nothing else changes - the
 * plan, the floors, the QR and the placeholder arena pins all read from this.
 */
export const USED_ROOMS = []

/** Real YUKTI room names, when they differ from what the board prints. */
export const ROOM_NAMES = {}

export const FLOORS = [
  {
    id: 'ground',
    label: 'Ground floor',
    building: 'Thiagarajar School of Business',
    viewBox: '-8 -8 551 810',
    rooms: [
      { n: '109', name: 'Director Office', size: '7.30M X 7.30M', x: 0, y: 0, w: 70, h: 68 },
      { n: '110', name: 'Visitors Room', size: '7.30M X 4.85M', x: 160, y: 0, w: 75, h: 68 },
      { n: '111', name: 'Classroom', size: '14.75M X 7.30M', x: 300, y: 0, w: 165, h: 68 },
      { n: 'RECORD', name: 'Record Room', size: '7.32M X 3.48M', x: 470, y: 18, w: 65, h: 50 },
      { n: '108', name: 'Principal', size: '7.30M X 3.95M', x: 70, y: 63, w: 90, h: 40 },
      { n: '107', name: 'COE', size: '6.10M X 7.30M', x: 70, y: 103, w: 90, h: 110 },
      { n: 'GENTS', name: 'Gents Toilet', size: '7.30M X 6.05M', x: 375, y: 93, w: 80, h: 85 },
      { n: 'LADIES', name: 'Ladies Toilet', size: '7.30M X 6.05M', x: 375, y: 178, w: 80, h: 65 },
      { n: '106', name: 'Health Center', size: '7.30M X 3.85M', x: 0, y: 233, w: 70, h: 55 },
      { n: '105', name: 'IQAC', size: '7.30M X 3.35M', x: 0, y: 288, w: 70, h: 50 },
      { n: '104', name: 'Admission Office', size: '7.30M X 7.30M', x: 0, y: 338, w: 70, h: 75 },
      { n: '103', name: 'Tutorial Room', size: '7.30M X 9.72M', x: 0, y: 413, w: 70, h: 105 },
      { n: '116', name: 'Seminar Hall-II', size: '7.30M X 12.10M', x: 150, y: 308, w: 75, h: 160 },
      { n: '115', name: 'Seminar Hall-I', size: '7.30M X 12.10M', x: 295, y: 308, w: 80, h: 160 },
      { n: '112', name: 'Classroom', size: '7.30M X 12.10M', x: 460, y: 263, w: 75, h: 115 },
      { n: '113', name: 'Classroom', size: '7.30M X 12.10M', x: 460, y: 378, w: 75, h: 120 },
      { n: '102', name: 'Classroom', size: '12.10M X 7.30M', x: 70, y: 538, w: 90, h: 100 },
      { n: '114', name: 'Classroom', size: '12.10M X 7.30M', x: 385, y: 538, w: 80, h: 100 },
      { n: '101', name: 'Admin Office', size: '22.40M X 7.30M', x: 0, y: 678, w: 295, h: 75 },
      { n: '117', name: 'IT & Server Room', size: '7.80M X 7.30M', x: 295, y: 678, w: 90, h: 75 },
      { n: '118', name: 'MDP Hall', size: '14.50M X 7.30M', x: 385, y: 678, w: 150, h: 75 },
    ],
    open: [
      { x: 70, y: 0, w: 90, h: 68 },
      { x: 0, y: 63, w: 70, h: 170 },
      { x: 160, y: 143, w: 90, h: 170 },
      { x: 225, y: 143, w: 75, h: 165 },
      { x: 250, y: 243, w: 75, h: 75 },
      { x: 295, y: 243, w: 75, h: 65 },
      { x: 295, y: 468, w: 110, h: 70 },
      { x: 375, y: 243, w: 85, h: 220 },
      { x: 460, y: 0, w: 75, h: 263 },
      { x: 0, y: 518, w: 70, h: 160 },
      { x: 160, y: 538, w: 90, h: 100 },
      { x: 0, y: 538, w: 70, h: 140 },
      { x: 295, y: 538, w: 90, h: 140 },
      { x: 465, y: 538, w: 70, h: 140 },
      { x: 300, y: 0, w: 105, h: 68 },
    ],
    stairs: [
      { x: 505, y: 0, w: 30, h: 18 },
      { x: 265, y: 168, w: 75, h: 55 },
      { x: 400, y: 533, w: 60, h: 30 },
    ],
    entrance: { x: 205, y: 753, w: 45, h: 35 },
  },
  {
    id: 'first',
    label: 'First floor',
    building: 'Thiagarajar School of Management',
    viewBox: '-8 -8 601 807',
    rooms: [
      { n: '209', name: 'Meditation Hall', size: '7.30M X 7.30M', x: 0, y: 10, w: 100, h: 60 },
      { n: '208', name: 'Dean MBA', size: '7.30M X 3.80M', x: 185, y: 10, w: 50, h: 60 },
      { n: '207', name: 'Dean PGDM', size: '7.30M X 3.80M', x: 235, y: 10, w: 45, h: 60 },
      { n: '210', name: 'Auditorium', size: '22.46M X 7.30M', x: 325, y: 10, w: 260, h: 60 },
      { n: '206', name: 'Discussion Room', size: '7.30M X 3.80M', x: 100, y: 105, w: 85, h: 45 },
      { n: '205', name: 'Classroom', size: '6.10M X 7.30M', x: 100, y: 150, w: 85, h: 95 },
      { n: 'GENTS', name: 'Gents Toilet', size: '7.30M X 6.05M', x: 425, y: 115, w: 80, h: 65 },
      { n: 'LADIES', name: 'Ladies Toilet', size: '7.30M X 6.05M', x: 425, y: 180, w: 80, h: 65 },
      { n: '204', name: 'Classroom', size: '7.30M X 12.10M', x: 0, y: 275, w: 100, h: 145 },
      { n: '203', name: 'Classroom', size: '7.30M X 12.10M', x: 0, y: 420, w: 100, h: 145 },
      { n: 'STACK-A', name: 'Stack Room', size: '6.00M X 6.35M', x: 260, y: 295, w: 65, h: 50 },
      { n: 'STACK-B', name: 'Stack Room', size: '7.30M X 12.10M', x: 160, y: 365, w: 70, h: 130 },
      { n: 'OPEN', name: 'Open Area', size: '', x: 260, y: 365, w: 65, h: 70 },
      { n: 'READING', name: 'Reading Room', size: '7.30M X 12.10M', x: 325, y: 360, w: 75, h: 135 },
      { n: 'LIBRARY', name: 'Library', size: '6.00M X 6.35M', x: 270, y: 475, w: 60, h: 55 },
      { n: '211', name: 'Computer Lab', size: '7.30M X 23.83M', x: 505, y: 280, w: 80, h: 285 },
      { n: '202', name: 'Classroom', size: '12.10M X 7.30M', x: 95, y: 595, w: 90, h: 100 },
      { n: '212', name: 'Classroom', size: '12.10M X 7.30M', x: 425, y: 595, w: 80, h: 100 },
      { n: '201', name: 'Faculty Room-II', size: '22.46M X 7.30M', x: 0, y: 725, w: 295, h: 60 },
      { n: '213', name: 'Faculty Room-I', size: '22.46M X 7.30M', x: 330, y: 725, w: 255, h: 60 },
    ],
    open: [
      { x: 100, y: 10, w: 85, h: 60 },
      { x: 280, y: 10, w: 45, h: 60 },
      { x: 0, y: 70, w: 100, h: 205 },
      { x: 100, y: 70, w: 85, h: 35 },
      { x: 185, y: 70, w: 95, h: 205 },
      { x: 100, y: 245, w: 85, h: 30 },
      { x: 280, y: 245, w: 145, h: 50 },
      { x: 325, y: 70, w: 100, h: 175 },
      { x: 505, y: 70, w: 80, h: 210 },
      { x: 100, y: 245, w: 60, h: 30 },
      { x: 225, y: 295, w: 35, h: 490 },
      { x: 400, y: 295, w: 105, h: 270 },
      { x: 130, y: 565, w: 70, h: 160 },
      { x: 290, y: 565, w: 135, h: 160 },
      { x: 505, y: 565, w: 80, h: 160 },
      { x: 295, y: 725, w: 35, h: 60 },
    ],
    stairs: [
      { x: 185, y: 200, w: 70, h: 45 },
      { x: 430, y: 555, w: 75, h: 40 },
      { x: 560, y: 690, w: 25, h: 30 },
    ],
    entrance: { x: 250, y: 750, w: 45, h: 35 },
  },
]

export default FLOORS
