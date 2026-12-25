# Training the exercise model

The data is not in this repository. It is MM-Fit: 21 workouts, 10 exercises, about 2,000 reps, as body positions.
Strömbäck, Huang, Radu, "MM-Fit: Multimodal Deep Learning for Automatic Exercise Logging across Sensing Devices", IMWUT 4(4), 2020, doi 10.1145/3432701.
The videos are published under CC BY 4.0 (Zenodo record 7672767). The download with the body positions does not state a licence, so ask the authors before selling an app with this model.

1. Get `mm-fit.zip` from the links at https://mmfit.github.io, and put `wNN_labels.csv`, `wNN_pose_2d.npy` and `wNN_pose_3d.npy` in `training/mmfit/`.
2. Install Python 3.12 with `numpy` and `torch`. No graphics card is needed.
3. In this folder: `python train.py` (5 to 10 minutes), `python check.py`, then `python export.py`.
4. Put the numbers `export.py` prints into `WANT` in `packages/pose/test/recognise.test.ts`, and run `npm test`.

Workouts 09, 10 and 11 are never trained on. They are only for the final check. 14, 15 and 19 choose the best round.
Training also turns the 3D bodies to random camera angles, mirrors them, hides joints, and changes speed and arm positions (hanging arms, one weight at the chest, one arm resting).

**All 29 exercises.** Only the camera test uses this bigger model. The extra movements are 3D animations by [SportsReflector](https://sportsreflector.com/animations), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and changed here (new bodies, speeds and camera angles). They show one body, so these exercises still need a check on real people.

1. Put `golden-pose-108.parquet` from https://github.com/benjaminpires/sportsreflector-open-pose-3d in `training/sr/`, install `pandas` and `pyarrow`, and run `python moves.py`.
2. `python train_all.py 18` keeps some variations out of training. Test it with `MODEL=big.pt python check_all.py`.
3. `python train_all.py 22 final` uses every variation. `check_all.py` then only says something new about MM-Fit's people. `python export_all.py` packs it as `exerciseModelAll.ts`, and `WANT_ALL` in the test gets the numbers it prints.

To add an exercise, the model needs labelled recordings of it, from at least 10 people. Add its name to `CLASSES` here and to `KINDS` in `packages/pose/src/recognise.ts`, in the same order.
