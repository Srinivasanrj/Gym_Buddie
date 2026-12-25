import test from 'node:test';
import assert from 'node:assert/strict';
import { boxes, letters, readPicture, type Picture, type Text } from '../src/reader.ts';
import { GIVE_UP, mistakable, weightIn, WeightReader, weightsIn, type Unit } from '../src/weight.ts';
import { weightReport, weightResult } from '../src/weightTest.ts';

const T = (...texts: string[]): Text[] => texts.map((text) => ({ text, sure: 0.95 }));
const show = (...texts: string[]) => weightsIn(T(...texts)).map((r) => `${r.value}${r.unit ?? ''}`).join();
test('finds weights the way they are printed on dumbbells', () => {
  assert.deepEqual(['7.5 KG', '7,5kg', '10KG', 'KG 10', '20 LBS', '12.5', '10 KG / 22 LB', '1O'].map((x) => show(x)), ['7.5kg', '7.5kg', '10kg', '10kg', '20lb', '12.5', '10kg,22lb', '']);
  assert.equal(show('10', 'KG'), '10kg');
  assert.equal(show('10', '22', 'KG', 'LB'), '10,22');
});
test('other text is not a weight', () => {
  for (const x of ['2024', 'EST 1985', 'PRO 10 GYM', 'MODEL 30', '7.33', '500 KG', '0 KG', '05', 'HAMMER', '10 20 X']) assert.equal(show(x), '', x);
  assert.equal(weightsIn([{ text: '20 KG', sure: 0.4 }]).length, 0);
});
test('both units on one dumbbell are one weight. Two dumbbells are none', () => {
  assert.deepEqual(weightIn(T('10 KG', '22 LB'), 'lb'), { value: 22, unit: 'lb', sure: 0.95 });
  assert.equal(weightIn(T('10 KG', '12 KG'), 'kg'), null);
});
test('knows which numbers are easily mistaken', () => {
  const m = (value: number) => mistakable({ value, unit: 'kg', sure: 1 });
  assert.deepEqual([6, 9, 15, 25, 60, 68, 16, 2.5, 7.5, 10, 12, 20, 8, 12.5].filter(m), [6, 9, 15, 25, 68]);
});

const run = (units: Unit, known: number | null, pictures: Text[][], every = 0.4) => { const r = new WeightReader(units, known); pictures.forEach((p, i) => r.picture(p, i * every)); return r.end; };
const times = (n: number, ...x: string[]) => Array.from({ length: n }, () => T(...x));
test('one or two pictures are never enough', () => { assert.equal(run('kg', null, times(3, '10 KG')), null); assert.deepEqual(run('kg', null, times(4, '10 KG')), { kg: 10, sure: true, confidence: 0.95, from: 'read' }); });
test('pictures that disagree do not decide', () => {
  assert.equal(run('kg', null, [...times(3, '10 KG'), ...times(3, '16 KG'), ...times(2, '10 KG')]), null);
  assert.equal(run('kg', null, [...times(3, '10 KG'), ...times(1, '16 KG'), ...times(1, '10 KG')])!.sure, true);
});
test('doubtful readings are asked about, unless they are the expected weight', () => {
  const sure = (known: number | null, x: string) => { const e = run('kg', known, times(5, x))!; return [e.kg, e.sure]; };
  assert.deepEqual(sure(null, '10'), [10, false], 'no unit');
  assert.deepEqual(sure(10, '10'), [10, true]);
  assert.deepEqual(sure(2.5, '25 KG'), [25, false], 'the point may be missing');
  assert.deepEqual(sure(null, '9 KG'), [9, false], 'may be upside down');
  assert.deepEqual(sure(9, '9 KG'), [9, true]);
  assert.deepEqual(sure(5, '20 KG'), [20, false], 'a big jump');
  assert.deepEqual(sure(7.5, '10 KG'), [10, true]);
});
test('pounds are saved as kilos, and an expected weight stays exact', () => {
  assert.ok(Math.abs(run('lb', null, times(4, '20 LB'))!.kg! - 9.072) < 0.001);
  assert.equal(run('lb', 20 / 2.2046226, times(4, '20 LB'))!.kg, 20 / 2.2046226);
});
test('nothing to read: the expected weight is offered as a question, or the user types it', () => {
  const blank = Array.from({ length: GIVE_UP + 1 }, () => []);
  assert.deepEqual(run('kg', 7.5, blank, 1), { kg: 7.5, sure: false, confidence: 0, from: 'known' });
  assert.deepEqual(run('kg', null, blank, 1), { kg: null, sure: false });
});
test('the test report names the only bad result: wrong without asking', () => {
  const runs = [{ kind: 'camera', realKg: 10, readKg: 10, sure: true }, { kind: 'camera', realKg: 2.5, readKg: 25, sure: false }, { kind: 'photo', realKg: 5, readKg: null, sure: false }, { kind: 'camera', realKg: 8, readKg: 6, sure: true }] as const;
  assert.deepEqual(runs.map(weightResult), ['right', 'asked, wrong', 'not read', 'wrong']);
  assert.match(weightReport('PC', runs), /Total of 4: right 1, asked 1, not read 1, wrong without asking 1\.$/);
});

const page: Picture = { data: new Uint8Array(320 * 320 * 4).fill(90), width: 320, height: 320 };
function ink(angle: number, w = 90, h = 24) { // a slanted bar, as the first model would mark a word
  const data = new Float32Array(320 * 320), a = (angle * Math.PI) / 180;
  for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) { const dx = x - 150, dy = y - 170, u = dx * Math.cos(a) + dy * Math.sin(a), v = dy * Math.cos(a) - dx * Math.sin(a); if (Math.abs(u) < w / 2 && Math.abs(v) < h / 2) data[y * 320 + x] = 0.9; }
  return { data, dims: [1, 1, 320, 320] };
}
test('finds slanted words at the right place and angle', () => {
  for (const angle of [0, 30, 60, 90, 120, -30]) {
    const [b, ...more] = boxes(ink(angle), page), off = (((b.angle * 180) / Math.PI - angle) % 180 + 180) % 180;
    assert.ok(!more.length && Math.abs(b.x - 150) < 2 && Math.abs(b.y - 170) < 2 && Math.min(off, 180 - off) <= 3, `${angle}: ${JSON.stringify(b)}`);
  }
});
test('decodes letters, and keeps the way round that reads best', async () => {
  const say = (word: string, sure: number) => { const data = new Float32Array(8 * 4); [...word].forEach((l, i) => { data[(i * 2 + 1) * 4 + 'ABC'.indexOf(l) + 1] = sure; }); for (let i = 0; i < 8; i += 2) data[i * 4] = 1; return { data, dims: [1, 8, 4] }; };
  assert.deepEqual(letters(say('ABB', 0.5), ['A', 'B', 'C']), { text: 'ABB', sure: 0.5 });
  let n = 0;
  const [r] = await readPicture(page, { letters: ['A', 'B', 'C'], find: async () => ink(170), read: async () => (n++ ? say('CAB', 0.75) : say('BA', 0.5)) });
  assert.deepEqual([r, n], [{ text: 'CAB', sure: 0.75 }, 2]);
});
