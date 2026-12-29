# Training the exercise model

The data is not in this repository. It is MM-Fit: 21 workouts, 10 exercises, about 2,000 reps, as body positions.
Strömbäck, Huang, Radu, "MM-Fit: Multimodal Deep Learning for Automatic Exercise Logging across Sensing Devices", IMWUT 4(4), 2020, doi 10.1145/3432701.
The videos are published under CC BY 4.0 (Zenodo record 7672767). The download with the body positions does not state a licence, so ask the authors before selling an app with this model.

1. Get `mm-fit.zip` from the links at https://mmfit.github.io, and put `wNN_labels.csv`, `wNN_pose_2d.npy` and `wNN_pose_3d.npy` in `training/mmfit/`.
2. Install Python 3.12 with `numpy` and `torch`. No graphics card is needed.
3. In this folder: `python train.py 30` (about 10 minutes), `python check.py`, then `python export.py`.
4. Put the numbers `export.py` prints into `WANT` in `packages/pose/test/recognise.test.ts`, and run `npm test`.

Workouts 09, 10 and 11 are never trained on. They are only for the final check. 14, 15 and 19 choose the best round.
Training also turns the 3D bodies to random camera angles, mirrors them, hides joints, and changes speed and arm positions (hanging arms, one weight at the chest, one arm resting).

Training also uses windows in which a set has only just begun or ended, so the app answers sooner. Half of the pictures imitate a webcam (`webcam.py`): close, low or on a desk, from any side, sometimes without the legs. The rules in `recognise.ts` were chosen on workouts 14, 15 and 19 and judged on 9, 10 and 11, with `python check_webcam.py workout net.pt` and `python check_webcam.py all final.pt` (add `rules` to compare rules, `val` for the first group). `check.py` and `check_all.py` still use an older, slower rule.

**All 39 exercises.** The camera test uses this bigger model, and workouts use it for exercises the first one does not know. The extra movements are 3D animations by [SportsReflector](https://sportsreflector.com/animations), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and changed here (new bodies, speeds and camera angles). They show one body, so these exercises still need a check on real people.

1. Put `golden-pose-108.parquet` from https://github.com/benjaminpires/sportsreflector-open-pose-3d in `training/sr/`, install `pandas` and `pyarrow`, and run `python moves.py`.
2. `python train_all.py 18` keeps some variations out of training. Test it with `MODEL=big.pt python check_all.py`.
3. `python train_all.py 26 final` uses every variation. `check_all.py` then only says something new about MM-Fit's people. `python export_all.py` packs it as `exerciseModelAll.ts`, and `WANT_ALL` in the test gets the numbers it prints.

`made.py` builds the movements for 10 exercises without open recordings, from the steps the app shows. Nobody really did them, so treat these names as untested. `python made.py` draws them.

To add an exercise, the model needs labelled recordings of it, from at least 10 people. Add its name to `CLASSES` here and to `KINDS` in `packages/pose/src/recognise.ts`, in the same order.

**The five that were improved (27 December 2026).** Deadlift, bench press, lat pulldown, pull-up and plank. Two bench clips had been tracked half upright and are now laid flat (`flat()`), and varied deadlifts, bench presses, lying flies, squats with weights and standing still were added in `made.py`. A plank stays one hold while its name flickers.
Real people were only used for testing: joint angles of gym staff (Cridlig 2026, [Sana Exercise Pose Landmark Dataset](https://doi.org/10.5281/zenodo.18903598), CC BY 4.0), rebuilt as side views with average bone lengths. The range of the varied deadlifts was chosen after looking at these, so they are not a fully independent test.

| | Before | After |
| --- | --- | --- |
| Deadlift, rebuilt from real angles, named | 6 of 15 | 11 of 15 |
| Plank, the same | 5 of 5 | 5 of 5 |
| Bench press, animations from 8 sides, named | 46% | 88% |
| Deadlift, lat pulldown, pull-up, plank, animations | 100% | 100% |
| Squat, rebuilt from real angles, both knees alike | 12 of 12 | 12 of 12 |
| The first 10 exercises, 3 real workouts | 90 of 90 | 90 of 90 |

Bench press, lat pulldown and pull-up are still not checked on real people. The animations are the ones the network was trained on, so their numbers are too good. A cable pull-through is still called a deadlift.
The model in the app had 26 rounds, and then 8 gentle ones (`python train_all.py 8 final tune`) after the squats with weights and standing still were added. After a stop, add `resume` to the same command to go on from the last round.

## The other 24 (28 December 2026)

**Counting changed, the model did not.** Chest fly, rear fly, band pull-apart, mountain climber and leg press can now be counted from one side when the other is hidden (`one` in `packages/pose/src/counter.ts`). Dip and reverse snow angel are measured in a new way. The rules were chosen on one set of made films and checked on another. On the second set of 416 films, 93% are counted within one rep.

**Two trained models were tried and not used.** `train_all.py` and `made.py` now hold the settings of the second one: more hidden arms and legs, shallower movements, more neck and back turns. So running them does not give the model that is in the app.

| | In the app | Second try |
| --- | --- | --- |
| Hard films, named | 83% | 88% |
| Hard films, saved with the right name and count | 83% | 87% |
| Deadlifts from real joint angles, named | 11 of 15 | 9 of 15 |

Still weak: neck turn, seated knee lift with one knee hidden (counts half), and the Smith machine hip thrust, whose animation is faulty. None of the 24 was checked on real people.
