// Which filmed drawings become a sprite's attack poses, and what each needs (build.mjs). Pure data.
//
// Lengths are in the sprite's own px (the 128 px texture); a pose may reach outside it.

// Ashen Crown, as on the standing sprite (../sprite-trace/repaints.mjs): the iron circlet, seen a
// little from the side, and the cloak's burning edge.
const CIRCLET = ['.........mMm..', '...mMMwMM..mm.', 'mMM...........'];
const ASHEN = {
  colours: {
    m: '#6d6f79',
    M: '#a9acb6',
    w: '#d4d6dc',
    e: '#f0a24a',
    o: '#d2692c',
    r: '#8a3a22',
  },
  patches: {
    cock: { at: [58, 26], rows: CIRCLET },
    coil: { at: [70, 27], rows: CIRCLET },
    swing: { at: [88, 32], rows: ['..mm', 'MM..'] },
    hit: { at: [87, 39], rows: CIRCLET },
    follow: { at: [86, 38], rows: CIRCLET },
    recover: { at: [69, 29], rows: CIRCLET },
  },
  // along the cloak's far end, in this order, where its cloth meets the air
  hem: 'eor.oe.roe.',
};

export const VIDEO_POSES = {
  // One downward slash, Kling 4.5, 2027-01-01 (prompt and clip facts: README.md)
  edric: {
    source: 'docs/art/sprite-candidates-2027-01-01/edric-slash',
    sprite: 'lord_edric',
    // other looks of the same drawing: their colours are read off the two standing sprites
    looks: { lord_edric__ashen_crown: ASHEN },
    backdrop: [201, 62, 189],
    // clip px to one sprite px, and the clip px the texture's corner lies on
    pitch: 4.5584,
    corner: [-31.67, 132.99],
    // where the standing sprite has its blade and its head, which a look colours by themselves
    blade: [31, 56, 49, 78],
    head: [59, 17, 78, 36],
    bladeLength: 26.5,
    // Standing, his front foot is 5 px lower than his back one; in the clip both are on the back
    // one's line. Drawn this much lower, they are on the ground between the two.
    drop: 2,
    set: 'side',
    // A filmed blade comes out ragged, so it is drawn again from `grip` (the guard) along the
    // line to `toward`. `shift`: clip px that put the drawing's own pixels on the grid. `head`
    // as above; `clear`: a box of stray light the clip left, given its neighbours' colour.
    poses: {
      cock: { shift: [-1.1, -0.55], grip: [41.9, 24.4], toward: [26, 4], head: [50, 18, 70, 36] },
      coil: { shift: [0.55, 1.1], grip: [55, 21.6], toward: [31, 30.4], head: [66, 18, 86, 36] },
      swing: {
        shift: [1.1, 0.55],
        grip: [79, 17.2],
        toward: [56.6, 7.6],
        head: [76, 26, 98, 40],
        clear: [41, 47, 56, 67],
        trail: true,
      },
      hit: { shift: [0, 0.55], grip: [107.6, 67.6], toward: [131.6, 84], head: [83, 31, 105, 49] },
      follow: {
        shift: [-1.1, 0.55],
        grip: [107.9, 65.5],
        toward: [130.4, 81.7],
        head: [82, 30, 104, 48],
      },
      recover: {
        shift: [0, 0.55],
        grip: [75.6, 56.6],
        toward: [101, 55.6],
        head: [66, 22, 88, 41],
        over: true,
      },
    },
    // the second blow of a double, and a flurry's, strike the same way
    again: { cock2: 'coil', swing2: 'swing', hit2: 'hit', follow2: 'follow' },
    // the streak into a pose starts where the blade was in another
    smears: { swing: 'coil', hit: 'swing' },
  },
};
