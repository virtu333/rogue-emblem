// goldThread.js — a gold thread drawn from one unit to another over the map: a name lent
// (MapEnding.js), and the army tied together as the song answers (LastThreadBattle.js).
// Presentation only.

const GOLD = 0xffc24a;
const PALE = 0xfff0c4;
const DEPTH = 13; // over the units and their bars, under what they say
const POINTS = 29;

/**
 * @param {object} scene  the battle
 * @param {object} from  a drawn unit
 * @param {object} to  another
 * @param {{ still?: boolean, ms?: number, live?: () => boolean }} o
 * @returns {object|null} the line, for the caller to destroy
 */
export function drawGoldThread(
  scene,
  from,
  to,
  { still = false, ms = 620, live = () => true } = {},
) {
  if (!from?.graphic || !to?.graphic) return null;
  const line = scene.add.graphics().setDepth(DEPTH);
  line._forceWorldCamera = true; // it runs between tiles, whatever the map's zoom
  const a = { x: from.graphic.x, y: from.graphic.y - 4 };
  const b = { x: to.graphic.x, y: to.graphic.y - 6 };
  const sag = 10 + Math.hypot(a.x - b.x, a.y - b.y) * 0.12;
  const points = Array.from({ length: POINTS }, (_, i) => {
    const t = i / (POINTS - 1);
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * sag,
    };
  });
  const draw = (p) => {
    const upTo = points.slice(0, Math.max(2, Math.ceil(p * points.length)));
    line.clear();
    line.lineStyle(3, GOLD, 0.28).strokePoints(upTo);
    line.lineStyle(1, PALE, 0.95).strokePoints(upTo);
    const head = upTo.at(-1);
    if (p < 1) line.fillStyle(PALE, 1).fillCircle(head.x, head.y, 2);
  };
  if (still) {
    draw(1);
    return line;
  }
  const reel = { p: 0 };
  scene.tweens.add({
    targets: reel,
    p: 1,
    duration: ms,
    ease: 'Sine.easeInOut',
    onUpdate: () => live() && line.active && draw(reel.p),
    onComplete: () => line.active && draw(1),
  });
  return line;
}
