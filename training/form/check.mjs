// Plays the raw recordings through FormCoach, as the app does, with a model that never saw the person. See form.py.
import { readdirSync, readFileSync } from 'node:fs';
import { FormCoach } from '../../packages/pose/src/form.ts';
const D = process.argv[2] + '/', reps = JSON.parse(readFileSync(D + 'reps.json')), folds = JSON.parse(readFileSync(D + 'folds.json')), all = [];
const pc = (l, f) => (l.length ? `${Math.round((100 * l.filter(f).length) / l.length)}%` : '-'), COST = { n: 0, ms: 0 };
for (const file of readdirSync(D).filter((f) => f.endsWith('.bin'))) {
  const id = file.slice(0, -4), cam = +id.at(-1), vid = id.slice(0, -5), b = readFileSync(D + file), a = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const mine = reps.filter((r) => r.video_id === vid), sets = Map.groupBy(mine, (r) => r.person_orientation);
  for (const [turn, set] of sets) {
    const coach = new FormCoach(folds[set[0].person]), from = Math.min(...set.map((r) => +r.first_frame)) - 30, to = Math.max(...set.map((r) => +r.last_frame)) + 45, got = [];
    for (let i = Math.max(0, from); i < Math.min(to, a.length / 99); i++) {
      let seen = false; const l = Array.from({ length: 33 }, (_, j) => { const k = i * 99 + j * 3; seen ||= a[k + 2] > 0; return { x: a[k], y: a[k + 1], visibility: a[k + 2] }; });
      const t0 = performance.now(), before = coach.faults.length, n = coach.frame(seen ? l : null, 9 / 16, i / 30); COST.ms += performance.now() - t0; COST.n++;
      if (n) got.push({ ...n, judged: coach.faults.length > before });
    }
    for (const n of got) { const r = set.find((r) => Math.min(n.rep.to, r.last_frame / 30) - Math.max(n.rep.from, r.first_frame / 30) > 0.5 * (n.rep.to - n.rep.from)); all.push({ ...n, real: r ? (r.error_description || 'OK').replace('ERR_', '') : 'NONE', person: set[0].person, angle: Math.abs([0, 45, 90][cam - 1] - turn) }); }
  }
}
const names = ['SHALLOW_SQUAT', 'KNEES_INSIDE', 'KNEES_FORWARD', 'LIFTED_HEELS', 'TORSO_TO_SIDE'];
for (const [v, f] of [['front', (r) => r.angle <= 30], ['between', (r) => r.angle > 30 && r.angle < 60], ['side', (r) => r.angle >= 60], ['all', () => true]]) {
  const q = all.filter((r) => r.judged && f(r)), ok = q.filter((r) => r.real === 'OK'), bad = q.filter((r) => names.includes(r.real)), cue = q.filter((r) => r.fault);
  console.log(`${v}: good reps called wrong ${pc(ok, (r) => r.fault)} of ${ok.length}. Bad reps noticed ${pc(bad, (r) => r.fault)} of ${bad.length}, with the right name ${pc(bad, (r) => r.fault === r.real)}. When it calls a rep wrong, it was ${pc(cue, (r) => names.includes(r.real))}`);
  console.log('  right name:', names.map((n) => `${n} ${pc(q.filter((r) => r.real === n), (r) => r.fault === n)}`).join(', '));
}
console.log('good reps called wrong, by person:', [...new Set(all.map((r) => r.person))].map((p) => pc(all.filter((r) => r.judged && r.person === p && r.real === 'OK'), (r) => r.fault)).join(', '), `| ${(COST.ms / COST.n).toFixed(3)} ms a picture`);
