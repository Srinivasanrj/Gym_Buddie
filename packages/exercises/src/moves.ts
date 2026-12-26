// How each exercise looks: a jointed figure in a 200 by 200 box, moving through a few poses in a loop.
// Pure data and arithmetic, so every drawing can be checked without a phone.
// Angles are in degrees: 0 points right, 90 down, -90 up. Seen from the side, the figure faces right.
type Limb = readonly [upper: number, lower: number] | { to: readonly [x: number, y: number]; bend: 1 | -1 };
type Pose = {
  at: readonly [number, number]; // where the front ankle is, or the hip if `from` is 'hip'
  torso: number;                 // from the hip to the shoulders
  head?: number;
  arm: Limb; arm2?: Limb;        // the second one is behind the body
  leg: Limb; leg2?: Limb;
  foot?: number; foot2?: number;
  wide?: number; turn?: number;  // from the front: half the shoulder width, and where the face points (-1 to 1)
  reach?: number;                // from the front: how long the arms look, 1 is full length
};
type Line = readonly [x1: number, y1: number, x2: number, y2: number, width?: number];
export type Move = {
  view?: 'side' | 'front' | 'back'; from?: 'foot' | 'hip'; poses: readonly Pose[]; seconds?: number; // seconds for each step
  things?: readonly Line[];
  holds?: 'dumbbell' | 'upright' | 'handle' | 'bar'; both?: boolean; cable?: readonly [number, number]; band?: boolean; plate?: boolean; roller?: boolean;
  mat?: boolean; box?: string; // seen from above on a mat, and a closer view for small movements
};
export type Shape = { kind: 'line'; d: string; color: string; width: number } | { kind: 'dot'; x: number; y: number; r: number; color: string } | { kind: 'hair'; x: number; y: number; angle: number };

const FOOT = [95, 172] as const, FLOOR: Line = [12, 182, 188, 182, 4];
const CHAIR: Line[] = [[52, 150, 92, 150, 8], [54, 150, 48, 100, 7], [58, 152, 58, 180, 5], [88, 152, 88, 180, 5]];
const stand = { at: FOOT, torso: -90, leg: [90, 90] } as const;
const sit = { at: [76, 134], torso: -92, leg: [2, 90] } as const;
const line = (tilt: number) => ({ torso: -tilt, leg: [180 - tilt, 180 - tilt] }) as const; // the body in one straight line

export const MOVES: Record<string, Move> = {
  'goblet-squat': { holds: 'upright', poses: [{ ...stand, arm: [74, -64] }, { at: FOOT, torso: -62, arm: [88, -52], leg: [12, 112] }] },
  'bodyweight-squat': { poses: [{ ...stand, arm: [65, -45] }, { at: FOOT, torso: -60, arm: [55, -45], leg: [12, 112] }] },
  'chair-squat': { things: [[36, 150, 78, 150, 8], [38, 150, 32, 98, 7], [42, 152, 42, 180, 5], [74, 152, 74, 180, 5]], poses: [{ at: FOOT, torso: -78, arm: [55, 0], leg: [2, 94] }, { at: FOOT, torso: -50, arm: [40, 0], leg: [15, 108] }, { ...stand, arm: [88, 80] }, { at: FOOT, torso: -50, arm: [40, 0], leg: [15, 108] }] },
  'leg-press': { from: 'hip', plate: true, things: [[62, 160, 28, 100, 12], [62, 162, 96, 162, 10], [78, 166, 78, 180, 7]], poses: [{ at: [76, 146], torso: -122, arm: [70, 40], leg: [-55, 35], foot: -75 }, { at: [76, 146], torso: -122, arm: [70, 40], leg: [-17, 0], foot: -75 }] },
  'leg-curl': { from: 'hip', roller: true, things: [[46, 128, 92, 128, 10], [50, 124, 44, 66, 10], [68, 132, 68, 180, 7]], poses: [{ at: [68, 114], torso: -96, arm: [70, 30], leg: [0, 8], foot: -70 }, { at: [68, 114], torso: -96, arm: [70, 30], leg: [0, 112], foot: 20 }] },
  'chest-press': { from: 'hip', holds: 'handle', things: [...CHAIR, [54, 150, 52, 74, 9]], poses: [{ ...sit, arm: [130, -5] }, { ...sit, arm: [18, 2] }] },
  'lat-pulldown': { from: 'hip', holds: 'bar', cable: [100, 0], things: [[56, 150, 96, 150, 8], [74, 152, 74, 180, 6]], poses: [{ ...sit, torso: -94, arm: [-68, -78] }, { ...sit, torso: -102, arm: [85, -65] }] },
  'cable-row': { from: 'hip', holds: 'handle', cable: [200, 112], things: [[36, 158, 104, 158, 8], [70, 160, 70, 180, 7], [142, 124, 150, 168, 8]], poses: [{ at: [60, 142], torso: -74, arm: [20, 12], leg: [-14, 14], foot: -75 }, { at: [60, 142], torso: -94, arm: [122, -4], leg: [-14, 14], foot: -75 }] },
  'treadmill-walk': { from: 'hip', seconds: 0.45, things: [[20, 182, 170, 182, 9], [158, 180, 168, 92, 7], [146, 92, 170, 92, 7]], poses: [
    { at: [92, 96], torso: -88, arm: [115, 60], arm2: [65, 10], leg: [66, 92], leg2: [106, 124], foot2: 40 }, { at: [92, 95], torso: -88, arm: [90, 40], arm2: [90, 40], leg: [90, 90], leg2: [68, 122], foot2: 20 },
    { at: [92, 96], torso: -88, arm: [65, 10], arm2: [115, 60], leg: [106, 124], leg2: [66, 92], foot: 40 }, { at: [92, 95], torso: -88, arm: [90, 40], arm2: [90, 40], leg: [68, 122], leg2: [90, 90], foot: 20 }] },
  'romanian-deadlift': { holds: 'dumbbell', poses: [{ ...stand, arm: [84, 86] }, { at: FOOT, torso: -22, head: -30, arm: [100, 100], leg: [66, 97] }] },
  'dumbbell-bench-press': { from: 'hip', holds: 'dumbbell', things: [[44, 140, 124, 140, 10], [56, 144, 56, 180, 6], [112, 144, 112, 180, 6]], poses: [{ at: [116, 124], torso: 180, arm: [-90, -90], leg: [14, 95] }, { at: [116, 124], torso: 180, arm: [22, -90], leg: [14, 95] }] },
  'dumbbell-shoulder-press': { holds: 'dumbbell', poses: [{ ...stand, arm: [62, -82] }, { ...stand, arm: [-80, -88] }] },
  'dumbbell-row': { holds: 'dumbbell', things: [[118, 138, 180, 138, 9], [126, 142, 126, 180, 6], [172, 142, 172, 180, 6]], poses: [{ at: [78, 172], torso: -18, arm: [98, 94], arm2: { to: [128, 128], bend: 1 }, leg: [66, 100] }, { at: [78, 172], torso: -18, arm: [182, 88], arm2: { to: [128, 128], bend: 1 }, leg: [66, 100] }] },
  'bicep-curl': { holds: 'dumbbell', poses: [{ ...stand, arm: [90, 82] }, { ...stand, arm: [86, -58] }] },
  'reverse-lunge': { poses: [{ ...stand, at: [112, 172], arm: [70, -40], leg2: [90, 90] }, { at: [112, 172], torso: -86, arm: [70, -40], leg: [8, 94], leg2: [98, 172], foot2: 100 }] },
  'glute-bridge': { poses: [{ at: [140, 170], torso: 180, head: 180, arm: [6, 2], leg: [-50, 70] }, { at: [140, 170], torso: 160, head: 184, arm: [6, 2], leg: [-20, 85] }] },
  'push-up': { poses: [{ at: [32, 168], ...line(20), arm: { to: [156, 176], bend: 1 }, foot: 80 }, { at: [32, 168], ...line(9), arm: { to: [156, 176], bend: 1 }, foot: 80 }] },
  'reverse-snow-angel': { mat: true, view: 'back', from: 'hip', poses: [{ at: [100, 92], torso: -90, arm: [74, 82], leg: [86, 88] }, { at: [100, 92], torso: -90, arm: [-52, -68], leg: [86, 88] }] },
  plank: { seconds: 2, poses: [{ at: [32, 170], ...line(10), arm: { to: [174, 176], bend: 1 }, foot: 80 }, { at: [32, 170], torso: -11, leg: [169, 170], arm: { to: [174, 176], bend: 1 }, foot: 80 }] },
  'dead-bug': { from: 'hip', poses: [
    { at: [104, 164], torso: 180, arm: [-90, -90], arm2: [-86, -86], leg: [-90, 0], leg2: [-84, 4] }, { at: [104, 164], torso: 180, arm: [-164, -170], arm2: [-86, -86], leg: [-90, 0], leg2: [-12, -4], foot2: -80 },
    { at: [104, 164], torso: 180, arm: [-90, -90], arm2: [-86, -86], leg: [-90, 0], leg2: [-84, 4] }, { at: [104, 164], torso: 180, arm: [-90, -90], arm2: [-164, -170], leg: [-12, -4], leg2: [-84, 4], foot: -80 }] },
  'band-row': { holds: 'handle', band: true, cable: [182, 72], things: [[182, 30, 182, 180, 7]], poses: [{ ...stand, at: [80, 172], arm: [24, 10] }, { ...stand, at: [80, 172], arm: [128, -6] }] },
  'band-pull-apart': { view: 'front', from: 'hip', band: true, poses: [{ at: [100, 98], torso: -90, arm: [100, 100], reach: 0.3, leg: [84, 88] }, { at: [100, 98], torso: -90, arm: [4, 0], reach: 1, leg: [84, 88] }] },
  'calf-raise': { things: [[147, 28, 147, 180, 9]], poses: [{ ...stand, arm: { to: [139, 62], bend: 1 } }, { ...stand, at: [99, 161], arm: { to: [139, 62], bend: 1 }, foot: 45 }] },
  'desk-push-up': { things: [[146, 106, 192, 106, 8], [180, 108, 180, 180, 6]], poses: [{ at: [38, 170], ...line(55), arm: { to: [152, 99], bend: 1 }, foot: 40 }, { at: [38, 170], ...line(43), arm: { to: [152, 99], bend: 1 }, foot: 40 }] },
  'seated-knee-lift': { from: 'hip', things: CHAIR, poses: [{ ...sit, arm: [80, 40], leg2: [2, 90] }, { ...sit, arm: [80, 40], leg: [-42, 76], leg2: [2, 90] }, { ...sit, arm: [80, 40], leg2: [2, 90] }, { ...sit, arm: [80, 40], leg2: [-42, 76] }] },
  'march-in-place': { from: 'hip', seconds: 0.55, poses: [
    { at: [96, 92], torso: -90, arm: [118, 50], arm2: [55, -35], leg: [8, 92], leg2: [90, 90] }, { at: [96, 92], torso: -90, arm: [90, 20], arm2: [90, 20], leg: [90, 90], leg2: [90, 90] },
    { at: [96, 92], torso: -90, arm: [55, -35], arm2: [118, 50], leg: [90, 90], leg2: [8, 92] }, { at: [96, 92], torso: -90, arm: [90, 20], arm2: [90, 20], leg: [90, 90], leg2: [90, 90] }] },
  'shoulder-blade-squeeze': { box: '28 -6 144 144', view: 'back', from: 'hip', poses: [{ at: [100, 98], torso: -90, arm: [72, 84], wide: 21, leg: [86, 88] }, { at: [100, 98], torso: -90, arm: [62, 104], wide: 16, leg: [86, 88] }] },
  'neck-turn': { box: '46 -18 108 108', view: 'front', from: 'hip', poses: [0, 1, 0, -1].map((turn) => ({ at: [100, 98], torso: -90, arm: [78, 88], turn, leg: [86, 88] }) as const) },
  'seated-back-turn': { box: '16 24 168 168', view: 'front', from: 'hip', things: [[74, 136, 126, 136, 8], [78, 138, 78, 180, 5], [122, 138, 122, 180, 5]], poses: [0, 1, 0, -1].map((turn) => ({ at: [100, 122], torso: -90, arm: [82, 205], turn, wide: turn ? 13 : 19, leg: [60, 90] }) as const) },
  'hip-stretch': { seconds: 2, things: [[144, 92, 188, 92, 8], [178, 94, 178, 180, 6]], poses: [{ at: [122, 172], torso: -90, arm: { to: [147, 84], bend: 1 }, leg: [65, 105], leg2: { to: [80, 168], bend: -1 }, foot2: 35 }, { at: [122, 172], torso: -92, arm: { to: [147, 84], bend: 1 }, leg: [60, 118], leg2: { to: [80, 168], bend: -1 }, foot2: 35 }] },
};

const L = { torso: 50, head: 23, upper: 27, fore: 26, thigh: 40, shin: 40, foot: 15 };
const SKIN = '#B06F47', BACK_SKIN = '#8A5232', SHIRT = '#8C74F5', SHORTS = '#2B2B31', INK = '#161618', THING = '#8FA22A', BAND = '#D8447C';
type P = [number, number];
const go = ([x, y]: readonly [number, number], angle: number, length: number): P => [x + Math.cos((angle * Math.PI) / 180) * length, y + Math.sin((angle * Math.PI) / 180) * length];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function limb(a: Limb, b: Limb, k: number, from: P, one: number, two: number): [P, P] {
  if (!('to' in a) || !('to' in b)) {
    const [u, v] = a as [number, number], [u2, v2] = b as [number, number], middle = go(from, mix(u, u2, k), one);
    return [middle, go(middle, mix(v, v2, k), two)];
  }
  // The hand or foot stays in place, and the joint between is worked out.
  const x = mix(a.to[0], b.to[0], k) - from[0], y = mix(a.to[1], b.to[1], k) - from[1], far = Math.min(Math.hypot(x, y), one + two - 0.01);
  const straight = (Math.atan2(y, x) * 180) / Math.PI, open = (Math.acos(Math.min(1, Math.max(-1, (one * one + far * far - two * two) / (2 * one * far)))) * 180) / Math.PI;
  return [go(from, straight + a.bend * open, one), go(from, straight, far)];
}

export type Joints = { hip: P; shoulder: P; head: P; elbow: P; elbow2: P | null; hand: P; hand2: P | null; knee: P; knee2: P | null; ankle: P; ankle2: P | null };
type Drawing = { shapes: Shape[]; joints: Joints; toe: P };

// The figure at a moment in time.
export function figure(id: string, time: number): Drawing {
  const m = MOVES[id], n = m.poses.length, each = m.seconds ?? 1.3, turn = time / each, i = Math.floor(turn) % n;
  // Rests a moment in every pose, and speeds up and slows down gently in between.
  const part = Math.min(1, Math.max(0, ((turn % 1) - 0.1) / 0.8)), k = each < 1 ? turn % 1 : 0.5 - 0.5 * Math.cos(Math.PI * part);
  const a = m.poses[i], b = m.poses[(i + 1) % n], at: P = [mix(a.at[0], b.at[0], k), mix(a.at[1], b.at[1], k)];
  const num = (key: 'torso' | 'head' | 'foot' | 'foot2' | 'wide' | 'turn' | 'reach', none: number) => mix(a[key] ?? none, b[key] ?? none, k);
  const shapes: Shape[] = [], line = (points: readonly (readonly [number, number])[], color: string, width: number) => { shapes.push({ kind: 'line', d: points.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '), color, width }); };
  for (const [x1, y1, x2, y2, w = 6] of [m.mat ? [100, 22, 100, 172, 76] as const : FLOOR, ...(m.things ?? [])]) line([[x1, y1], [x2, y2]], m.mat ? '#C3DB3C' : THING, w);

  if (m.view === 'front' || m.view === 'back') {
    const hip = at, shoulder = go(hip, num('torso', -90), L.torso), wide = num('wide', 19), reach = num('reach', 1), face = num('turn', 0), seated = id === 'seated-back-turn';
    const hands: P[] = [], ankles: P[] = [], knees: P[] = [], arms: P[][] = [];
    for (const side of [1, -1] as const) {
      const flip = (p: P, around: number): P => (side === 1 ? p : [2 * around - p[0], p[1]]);
      const from: P = [hip[0] + 9, hip[1]], [knee, ankle] = limb(a.leg, b.leg, k, from, seated ? 16 : L.thigh, L.shin);
      line([from, knee, ankle].map((p) => flip(p, hip[0])), SKIN, 14); line([from, go(from, seated ? 60 : 86, seated ? 14 : 22)].map((p) => flip(p, hip[0])), SHORTS, 20);
      line([ankle, [ankle[0] + 3, ankle[1] + 5]].map((p) => flip(p as P, hip[0])), '#FFFFFF', 10); ankles.push(flip(ankle, hip[0])); knees.push(flip(knee, hip[0]));
      const joint: P = [shoulder[0] + wide, shoulder[1] + 4], [elbow, hand] = limb(a.arm, b.arm, k, joint, L.upper * reach, L.fore * reach);
      arms.push([joint, elbow, hand].map((p) => flip(p, shoulder[0]))); hands.push(arms.at(-1)![2]);
    }
    const w = wide - 4, chest = `M${shoulder[0] - w} ${shoulder[1] + 5} L${shoulder[0] + w} ${shoulder[1] + 5} L${hip[0] + 9} ${hip[1] - 4} L${hip[0] - 9} ${hip[1] - 4} Z`;
    line([shoulder, go(shoulder, -90, 12)], '#995C39', 11);
    shapes.push({ kind: 'line', d: chest, color: SHIRT, width: 14 });
    for (let y = 12; y < 42; y += 10) line([[shoulder[0] - 10, shoulder[1] + y], [shoulder[0] + 10, shoulder[1] + y]], SHIRT, 14);
    if (m.view === 'back') for (const side of [1, -1]) line([[shoulder[0] + side * (wide - 11), shoulder[1] + 9], [shoulder[0] + side * (wide - 13), shoulder[1] + 24]], '#6A52D0', 4);
    const head = go(shoulder, -90, L.head);
    for (const arm of arms) { line(arm, SKIN, 11); line([arm[0], [mix(arm[0][0], arm[1][0], 0.45), mix(arm[0][1], arm[1][1], 0.45)]], SHIRT, 14); }
    if (m.band) line([hands[0], hands[1]], BAND, 4);
    shapes.push({ kind: 'dot', x: head[0], y: head[1], r: 14, color: m.view === 'back' ? SHORTS : SKIN });
    if (m.view === 'front') {
      line([[head[0] - 10 - face * 3, head[1] - 7], [head[0] - face * 5, head[1] - 12], [head[0] + 10 - face * 3, head[1] - 7]], SHORTS, 8);
      for (const eye of [-4.5, 4.5]) shapes.push({ kind: 'dot', x: head[0] + eye * (1 - Math.abs(face) * 0.4) + face * 8, y: head[1] + 1, r: 1.8, color: INK });
    }
    return { shapes, joints: { hip, shoulder, head, elbow: arms[0][1], elbow2: arms[1][1], hand: hands[0], hand2: hands[1], knee: knees[0], knee2: knees[1], ankle: ankles[0], ankle2: ankles[1] }, toe: ankles[0] };
  }

  const torso = num('torso', -90);
  let hip: P = at;
  if (m.from !== 'hip') { const [, end] = limb(a.leg, b.leg, k, [0, 0], L.thigh, L.shin); hip = [at[0] - end[0], at[1] - end[1]]; }
  const shoulder = go(hip, torso, L.torso), tilt = mix(a.head ?? a.torso, b.head ?? b.torso, k), head = go(shoulder, tilt, L.head);
  const leg = limb(a.leg, b.leg, k, hip, L.thigh, L.shin), leg2 = a.leg2 && b.leg2 ? limb(a.leg2, b.leg2, k, hip, L.thigh, L.shin) : null;
  const arm = limb(a.arm, b.arm, k, shoulder, L.upper, L.fore), arm2 = a.arm2 && b.arm2 ? limb(a.arm2, b.arm2, k, shoulder, L.upper, L.fore) : null;
  const drawLeg = ([knee, ankle]: [P, P], foot: number, skin: string, shoe: string) => {
    line([hip, knee, ankle], skin, 15); line([hip, [mix(hip[0], knee[0], 0.6), mix(hip[1], knee[1], 0.6)]], SHORTS, 21);
    line([go(ankle, foot + 90, 4), go(go(ankle, foot + 90, 4), foot, L.foot)], shoe, 9);
  };
  if (m.cable) line([arm[1], m.cable], m.band ? BAND : INK, m.band ? 4 : 2.5);
  if (arm2) line([shoulder, ...arm2], BACK_SKIN, 10);
  if (leg2) drawLeg(leg2, num('foot2', 0), BACK_SKIN, '#C9C9CF');
  drawLeg(leg, num('foot', 0), SKIN, '#FFFFFF');
  if (m.plate) line([go([leg[1][0] + 10, leg[1][1] - 6], -80, 24), go([leg[1][0] + 10, leg[1][1] - 6], 100, 24)], INK, 7);
  if (m.roller) { const pad = go(leg[1], leg[1][1] > leg[0][1] + 25 ? 180 : 90, 11); shapes.push({ kind: 'dot', x: pad[0], y: pad[1], r: 7, color: INK }); }
  line([shoulder, head], '#995C39', 11);
  line([go(hip, torso, 8), go(shoulder, torso + 180, 6)], SHIRT, 26);
  shapes.push({ kind: 'dot', x: head[0], y: head[1], r: 13, color: SKIN }, { kind: 'hair', x: head[0], y: head[1], angle: tilt + 90 });
  const [x, y] = arm[1];
  if (m.holds === 'dumbbell') { line([[x - 9, y], [x + 9, y]], INK, 4); line([[x - 9, y - 4], [x - 9, y + 4]], INK, 8); line([[x + 9, y - 4], [x + 9, y + 4]], INK, 8); }
  if (m.holds === 'upright') { line([[x, y - 10], [x, y + 10]], INK, 5); line([[x - 7, y - 11], [x + 7, y - 11]], INK, 8); line([[x - 7, y + 11], [x + 7, y + 11]], INK, 8); }
  if (m.holds === 'handle') line([[x + 3, y - 8], [x + 3, y + 8]], INK, 5);
  if (m.holds === 'bar') shapes.push({ kind: 'dot', x, y, r: 6, color: INK });
  line([shoulder, ...arm], SKIN, 11);
  line([shoulder, [mix(shoulder[0], arm[0][0], 0.5), mix(shoulder[1], arm[0][1], 0.5)]], '#7A61E6', 14);
  return { shapes, joints: { hip, shoulder, head, elbow: arm[0], elbow2: arm2?.[0] ?? null, hand: arm[1], hand2: arm2?.[1] ?? null, knee: leg[0], knee2: leg2?.[0] ?? null, ankle: leg[1], ankle2: leg2?.[1] ?? null }, toe: go(leg[1], num('foot', 0), L.foot) };
}
// Around the head, drawn upright and facing right.
export const HAIR = 'M-13 3 C-17 -13 -6 -19 3 -16 C11 -15 14 -9 12 -5 C5 -7 -2 -6 -5 -3 C-6 1 -8 6 -11 7 Z';
export const BOX = '-22 -24 244 244';
