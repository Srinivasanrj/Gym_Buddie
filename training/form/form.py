"""Trains and tests the squat form model.
1. Get Segmentation.csv and jointSequences-mediapipe.zip from https://zenodo.org/records/23018128 (CC BY-NC 4.0) and unpack them into one folder.
2. pip install numpy scikit-learn
3. In this folder: python form.py prepare FOLDER, node reps.mjs FOLDER, python form.py train FOLDER, node check.mjs FOLDER
train writes packages/pose/src/formModel.ts. check.mjs tests on each person with a model that never saw them."""
import numpy as np, json, sys, csv, glob, os
from concurrent.futures import ProcessPoolExecutor
F = ['SHALLOW_SQUAT', 'KNEES_INSIDE', 'KNEES_FORWARD', 'LIFTED_HEELS', 'TORSO_TO_SIDE']
SKIP = {('diag', 'TORSO_TO_SIDE'), ('side', 'TORSO_TO_SIDE'), ('side', 'KNEES_INSIDE')}  # an angle that cannot show it

def prepare(D):
    for f in glob.glob(D + '/**/ex6_*_2d.npy', recursive=True):
        a = np.nan_to_num(np.load(f, allow_pickle=False).astype('<f4')); a[:, :, [0, 1, 3]].tofile(D + '/' + os.path.basename(f)[:-7] + '.bin')
    json.dump([r for r in csv.DictReader(open(glob.glob(D + '/**/Segmentation.csv', recursive=True)[0]), delimiter=';') if r['exercise_id'] == '6'], open(D + '/reps.json', 'w'))

class Data:
    def __init__(s, D):
        d = json.load(open(D + '/ts.json')); g = lambda k: np.array([r[k] for r in d])
        s.X, s.P, s.A, s.E, S, T = g('x'), g('p'), g('v'), g('e'), g('s'), g('t')
        s.W = s.X[:, 70]; s.Z = s.X.copy(); s.cal = np.zeros(len(d), bool); s.w0 = s.W.copy()
        for k in set(S):  # every rep is compared with the person's first two good reps from the same angle
            i = np.where(S == k)[0]; o = i[s.E[i] == 'OK']; o = o[np.argsort(T[o])][:2]
            if len(o) < 2: s.cal[i] = True; continue
            s.cal[o] = True; s.Z[i] -= s.X[o].mean(0); s.w0[i] = s.W[o].mean()

def fit(d, a, y):
    from sklearn.linear_model import LogisticRegression
    m, sd = d.Z[a].mean(0), np.maximum(d.Z[a].std(0), 1e-3)
    c = LogisticRegression(C=.05, max_iter=3000, class_weight='balanced').fit((d.Z[a] - m) / sd, y[a]); w = c.coef_[0] / sd
    return w, c.intercept_[0] - w @ m

def model(a):
    D, people = a; d = Data(D); use = np.isin(d.P, people) & ~d.cal
    md = lambda lo, hi: np.median(d.W[use & (d.A >= lo) & (d.A <= hi)])
    cuts = [(md(50, 60) + md(60, 70)) / 2, (md(20, 30) + md(30, 40)) / 2]; views = {}
    for v in ('front', 'diag', 'side'):
        here = use & ((d.w0 < cuts[0]) if v == 'side' else (d.w0 > cuts[1]) if v == 'front' else (d.w0 >= cuts[0]) & (d.w0 <= cuts[1])); views[v] = []
        for f in F:
            if (v, f) in SKIP: continue
            y = d.E == f; s = np.full(len(y), np.nan)
            for p in people:
                t = here & (d.P == p)
                if t.any(): w, b = fit(d, here & (d.P != p), y); s[t] = d.Z[t] @ w + b
            w, b = fit(d, here, y); limit = np.quantile(s[here & (d.E == 'OK')], .99)  # 1 in 100 good reps of people it did not train on
            views[v].append(dict(fault=f, bias=float(f'{b - limit:.5g}'), weights=[float(f'{x:.5g}') for x in w]))
    return dict(cuts=[float(f'{c:.5g}') for c in cuts], views=views)

if __name__ == '__main__':
    what, D = sys.argv[1:3]
    if what == 'prepare': prepare(D); sys.exit()
    al = sorted(set(Data(D).P.tolist())); names = al + ['final']
    with ProcessPoolExecutor(4) as ex: got = dict(zip(names, ex.map(model, [(D, [p for p in al if p != n]) for n in names])))
    json.dump(got, open(D + '/folds.json', 'w')); m = got['final']
    rows = ''.join(f'    {v}: [\n' + ''.join(f"      {{ fault: '{d['fault']}', bias: {d['bias']}, weights: {json.dumps(d['weights'], separators=(',', ':'))} }},\n" for d in l) + '    ],\n' for v, l in m['views'].items())
    open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../packages/pose/src/formModel.ts'), 'w').write(
        '// Made by training/form/form.py. Do not edit by hand.\n// Trained on REHAB26-ViewAngles (Zenodo 23018128), CC BY-NC 4.0: NOT for a product that is sold. See docs/FORM_ALGORITHM.md.\n'
        "import type { FormModel } from './form.ts';\nexport const FORM_MODEL: FormModel = {\n  cuts: " + json.dumps(m['cuts']) + ',\n  views: {\n' + rows + '  },\n};\n')
