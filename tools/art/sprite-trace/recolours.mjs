// Outfits that are the lord's own sprite in other colours (lib/recolour.mjs), by roster source
// id: rules in order, the first that fits a pixel wins. Boxes are in the finished sprite's
// pixels (128 x 128), as in repaints.mjs. Pure data.

// Ashen Crown: soot-black plate, a burnt cloak, copper edges (data/lordOutfits.json)
const HAIR = [
  [0, '#0a0406'],
  [15, '#2a1416'],
  [32, '#573028'],
  [41, '#734133'],
  [50, '#8f573f'],
];
const CLOAK = [
  [0, '#060408'],
  [15, '#1f1719'],
  [27, '#3d2f31'],
  [34, '#4d3c3c'],
  [52, '#77625c'],
];
const PLATE = [
  [0, '#030207'],
  [20, '#1a171c'],
  [35, '#302d33'],
  [52, '#46454d'],
  [75, '#6d6f79'],
  [99, '#a9acb6'],
];
const EDGE = [
  [52, '#824127'],
  [73, '#ae5f30'],
  [84, '#d2843f'],
  [97, '#eeb466'],
];
const LEATHER = [
  [0, '#080306'],
  [15, '#241216'],
  [32, '#4a2a26'],
  [50, '#7c4834'],
];
const TOE = [
  [55, '#6a3a2a'],
  [97, '#b07a50'],
];
const ashen = ({ sword, below, head, face, edges = [], boots = [] }) => [
  ...sword.map((box) => ({ box })),
  { b: [-60, -5.5], L: [6, 60], ramp: CLOAK },
  // below the brow, a brown pixel is the face's shade and not a lock of hair
  { box: below },
  { box: head, L: [6, 52], b: [3, 60], ramp: HAIR },
  ...face.map((box) => ({ box })),
  ...edges.map((box) => ({ box, L: [55, 100], ramp: EDGE, slot: 'trim' })),
  ...boots.map(([ramp, ...box]) => ({ box, L: [55, 100], ramp })),
  { b: [9, 80], L: [55, 100], ramp: EDGE, slot: 'trim' },
  { b: [5, 80], L: [6, 55], ramp: LEATHER },
  { L: [12, 100], ramp: PLATE },
];

export const RECOLOURS = {
  edric__ashen_crown: ashen({
    sword: [[31, 56, 49, 78]],
    below: [66, 31, 72, 36],
    head: [59, 18, 78, 33],
    face: [
      [61, 24, 74, 34],
      [66, 35, 72, 36],
    ],
    // the tabard's border and the cloak's far corner, drawn in pale teal
    edges: [
      [66, 59, 69, 72],
      [89, 68, 93, 73],
    ],
    boots: [
      [TOE, 52, 78, 58, 82],
      [TOE, 82, 78, 88, 85],
    ],
  }),
  edric_promoted__ashen_crown: ashen({
    sword: [
      [25, 53, 45, 76],
      [46, 53, 48, 58],
      [49, 53, 50, 57],
    ],
    below: [69, 26, 75, 30],
    head: [60, 14, 81, 27],
    face: [
      [64, 22, 78, 31],
      [69, 32, 71, 32],
    ],
    edges: [[66, 50, 74, 75]],
    boots: [[PLATE, 87, 82, 95, 87]],
  }),
};
