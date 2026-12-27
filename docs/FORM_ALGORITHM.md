# Form correction: the algorithm

Written 27 December 2026. Status: **squats and push-ups are in the app, tested on recordings only. The other exercises are not built.**
This is now a hackathon project, so non-commercial data may be used. See also [VISION.md](VISION.md).

## Result: squat

Real recordings played through the app's own code (`packages/pose/src/form.ts`).

**Test 1: REHAB26-ViewAngles [11].** 554 squats by 5 people, each filmed by 3 iPhones, 29 camera angles. Each person was tested with a model that never saw them.

| | Front | Between | Side | All |
| --- | --- | --- | --- | --- |
| Good squats called wrong | 7% | 2% | 7% | **5%** |
| Bad squats noticed | 84% | 87% | 82% | **85%** |
| When it calls a rep wrong, the rep really was bad | 95% | 98% | 95% | **96%** |

How often it names the right mistake:

| Mistake | Front | Between | Side |
| --- | --- | --- | --- |
| Heels lifting | 92% | 84% | 83% |
| Too shallow | 79% | 86% | 89% |
| Knees caving in | 95% | 88% | Weak, 12% |
| Knees too far forward | 37% | 60% | 58% |
| Leaning to one side | 41% | Not judged | Not judged |

**Test 2: REHAB24-6 [12].** 9 other people, 2 cameras, 195 squats, never used for training.

| | Flagged | Spoken aloud |
| --- | --- | --- |
| Reps 3 to 5 of each set, labelled correct (107 views) | 14% | **3%** |
| Later reps, labelled correct (87 views) | 76% | 43% |
| Reps labelled incorrect (117 views) | 91% | |

Taken as labelled, 42% of all correct reps were flagged and 21% were corrected aloud. Many of those labels look wrong: photos of 4 of the flagged sets (008, 022, 038, 118) show heels clearly off the floor in reps labelled correct. The other flagged later reps were not all checked, so treat the 3% as promising, not proven. A trainer should label these again.

**Test 3: the running web app**, with a gym clip of one person as its camera. It stopped the set at 10 both times and corrected the bad reps, but also said "Keep your heels down" once in 10 good reps.

**What it does:** it learns from the first 2 reps of each set how this person squats from this angle, and compares later reps with them. It speaks only after two flagged reps in a row. A dropped chest is a plain rule (11 degrees more than usual, not from the front), because the training data has no example of it. The limit was set on test 1, after seeing the gym clip.

**Read these numbers with care:**

- The mistakes were acted, and most judged reps were bad. With mostly good reps, a larger share of corrections will be wrong.
- If the first 2 reps are bad, it learns bad form. After the camera is turned, it needs 2 new reps.
- It often notices a bad rep but names the wrong mistake.
- No weights in the tests. Not tried on a phone or with a live person yet.
- An earlier version of this page had other numbers. They came from a model trained on stretched pictures: the iPhone videos are portrait and were read as landscape.

**Counting squats.** "Not counted. Go lower" was said for some good squats. The smallest whole rep is now 24 instead of 30 (in 60ths of the trunk):

| | Before | Now |
| --- | --- | --- |
| Good squats counted, test 1 (828 views) | 97% | 99% |
| Good squats counted, test 2, reps 1 to 5 (180 views) | 87% | 94% |
| Squats that were too shallow but counted, test 1 (168 views) | 13% | 28% |

The form coach tells people to go deeper. The limit was chosen on these same recordings.

To repeat it: `training/form/form.py`. The model comes from non-commercial data, so **it must be trained again on other data before anything is sold.**


## Result: push-ups

`packages/pose/src/pushupForm.ts`, for push-ups on the floor and on a desk. It is one plain rule, not a trained model: how far the hips are above or below the line from shoulder to ankle at the lowest point, compared with this person's first 2 reps. It only judges from the side.

Tested on REHAB24-6 [12]: 10 people doing push-ups with their hands on a table, 107 reps.

| Hips sagging or too high | Good reps called wrong | Bad reps caught |
| --- | --- | --- |
| Limits chosen without the tested person | 9% of 34 (one spoken) | 94% of 34 |
| Limits in the app, chosen on all 10 people | 0% of 34 | 85% of 34 |

The first row is the fairer estimate of the method. The app uses more careful limits, which say less.

- The dataset does not name the mistakes. They were named here by looking at the pictures.
- 6 people had high hips, but only 2 had sagging hips. Sagging is the weaker half.
- Good reps are few: 34, by 9 people.
- Real floor push-ups: three public clips from PushUpBench [14] (CC BY 4.0). No correction was spoken. There are no bad floor push-ups in the test.
- **Elbows flaring out is not noticed.** It needs a front view, and only one person did it. A person who stayed too upright was not noticed either.

## Decision

Use a **hybrid**: 3D body tracking and measured rules, plus a small model trained on trainer-labelled reps. Both run on the phone.
A large AI model (Gemini, GPT, Claude) may word the advice and write the report. It never judges form.

The main product rule: **if the app is not sure, it stays silent.** A wrong correction is worse than none.

## Why not the simpler options

| Option | Verdict | Evidence |
| --- | --- | --- |
| Current form checker | Not good enough | Fixed 2D angles. Only tested on a simulated figure. A 2026 study found that 2D joint angles are highly sensitive to camera angle, and that views not from the side can mislead even when the technique is sound [1] |
| Large video AI as the judge | **No** | On real squats and overhead presses, Gemini 3.1 Pro scored 56% where guessing scores 50% [2]. On a benchmark of 30 bodyweight exercises, the best model named the right detail 51% of the time, and 65% of the errors it flagged were real [3] |
| Ready-made SDK | Test as a rival | KinesteX claims form correction on gym machines and high accuracy, but it is the vendor's own figure and prices are not public [4]. QuickPose has public prices, but its fitness page gives no accuracy figures for form [5] |
| Trained model alone | Not yet | Needs labelled data we do not have, and cannot explain why a rep was wrong |

## How it works

1. **Track the body in 3D.** Start with MediaPipe, which the app already uses. It also outputs depth, but the app throws that away on phones (`toLandmarks` in `apps/mobile/src/platform/PoseView.tsx`). Compare it with InstantHMR `medium-commercial`, reported at 5.5 ms per person on a Galaxy S23 [6].
2. **Check whether it can judge.** Camera angle, visible joints, tracking quality and other people. Each fault lists the angles it can be judged from. Otherwise that fault is off.
3. **Split the set into reps and phases.** The existing rep counter does the first part.
4. **Measure.** Depth, trunk angle, left-right difference, joint path and speed, compared with the exercise's limits and with the user's own good reps.
5. **Second opinion.** A small model looks at the same body movement and scores each fault. It is trained on reps labelled by trainers.
6. **Decide.** Speak only when both agree and the fault repeats in 2 reps. One short cue, most important first. Then praise the fix.
7. **Explain.** After the set, a language model may put the measured facts into the buddy's words.

**Never claimed:** a rounded lower back, grip, foot pressure or injury risk. Joints do not show them reliably.

## First version

Five exercises: **squat, push-up, bicep curl, shoulder press, dumbbell row.** They are common, the app already recognises them, and the test dataset below contains all five.
Machines and barbell lifts come later, each through the same gates.

## Gates

Measured on people never used for tuning or training, separately for each exercise and camera angle.

| Gate | Must reach |
| --- | --- |
| Good sets that get a wrong correction | At most 5% |
| Corrections that are right | At least 95% |
| Clear faults that are caught | At least 70% |
| Time from the end of a rep to the cue | Under 0.5 seconds |
| Time it stays silent because it cannot judge | Measured and reported, never hidden |

An exercise or angle that fails is shipped with counting only. These numbers are starting targets. Trainers also disagree with each other, so their agreement must be measured first: the app cannot be proven better than its labels.

To show at most 5% wrong corrections with 95% confidence takes about 60 good sets with no mistake at all, for each exercise and angle, and more if there are any mistakes.

## Test data

| Dataset | Use | Terms |
| --- | --- | --- |
| Mendeley, seven exercises [7] | Not used: the site blocks automated downloads, and another team found the good/bad labels do not carry over to new people [13] | CC BY 4.0, so commercial use is allowed with credit. 26 people, filmed in a gym on phones, from the front, side and diagonal. Labelled good or bad only, **not which mistake** |
| REHAB26-ViewAngles [11] | **Used** for squat | CC BY-NC 4.0. Named mistakes. Also has arm raises to the side |
| REHAB24-6 [12] | **Used** as a second test for squat, and for push-ups | CC BY-NC 4.0. Correct or incorrect only. Squat, lunge, push-up on a table |
| Qualcomm QEVD [8] | **Do not use** | Its licence bans commercial use, including models made from it |
| Fitness-AQA [9] | **Do not use** without permission | Non-commercial only |
| Fit3D [10] | Ask for a commercial licence | Non-commercial by default. 3D ground truth for 37 exercises |
| Our own recordings | **Decides what ships** | We own it, with written consent |

**The gap:** no dataset found is both free for commercial use and labelled with the exact mistake. We have to record our own:

- At least 40 people of different build, height, clothing and skill
- The five exercises, good reps and natural mistakes, 3 camera angles, in real gyms
- Two qualified trainers label every rep separately, naming the mistake. A third settles disagreements
- A third of the people are locked away for the final test

## Order of work

1. Backtest the current checker on the Mendeley videos. This gives an honest starting score.
2. Test 3D tracking and the improved rules on the same videos. Keep some people hidden.
3. Run the same videos through a KinesteX trial, if its terms allow it.
4. **Decide: build or buy.** If the SDK clearly wins, use it and spend our time on the buddy.
5. Record our own data, train the second opinion, and run the gates.
6. Connect only what passed.

## Open risks

- `medium-commercial` is clearly less accurate than the non-commercial version: 72.2 against 48.8 mm on one benchmark [6]. Its speed on iPhones was not found.
- It is under Meta's SAM License. Have a lawyer read it, and the MM-Fit terms (`training/README.md`), before selling.
- Two datasets' "good" and "bad" can mean different things. That is why our own labels decide.

## Sources

1. https://arxiv.org/abs/2608.24384
2. https://arxiv.org/abs/2604.08294 (Table 1, balanced accuracy on Fitness-AQA)
3. https://arxiv.org/abs/2608.08736 (Table 1, Gemini 3.1 Pro precision 65.2%, GPT-5.5 perception accuracy 51.2%)
4. https://www.kinestex.com/
5. https://quickpose.ai/our_services/fitness/ and https://quickpose.ai/sdk-pricing/
6. https://github.com/Naturalpad-studio/InstantHMR
7. https://data.mendeley.com/datasets/kgbb3yn47p/3
8. https://www.qualcomm.com/developer/software/qevd-dataset
9. https://github.com/ParitoshParmar/Fitness-AQA
10. https://fit3d.imar.ro/legal
11. https://zenodo.org/records/23018128
12. https://zenodo.org/records/13305826
13. https://github.com/shivshekhar12/exercise-form-evaluator
14. https://huggingface.co/datasets/anonymousatom/pushupbench
