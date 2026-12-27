# Gym Buddie: vision and gaps

Written 27 December 2026. The gaps come from reading the code at commit `a58fec4`. The app and its tests were not run for this.

## The vision

People are tired of health and gym apps that are really forms. Gym Buddie has no forms and no manual logging.
It is a personal Gen Z gym buddy that you talk to, and it gets to know you from the conversation.

**The USP is the live session.** Put the phone on a tripod, turn on the camera and train. The buddy:

1. **Sees** you and the machine, and understands which exercise you are starting.
2. **Counts** every rep out loud.
3. **Corrects** you. It spots a wrong position or bad form and nudges you into the right one, before and during the set.
4. **Pushes** you through the last reps, like a personal trainer shouting next to you.
5. **Follows** you to the next exercise in the same session, with nothing to tap.
6. **Suggests** when to rest and what to do next, but always adapts to what you actually do.
7. **Reports** at the end: exercises, sets, reps, form, intensity and gaps.
8. **Edits** the session into a 30-second, 1-minute or 2-minute video with music and trending styles, ready for Instagram or X.

### Principles

Use these to judge every feature.

- **Talk, don't type.** If the buddy can hear it, see it or work it out, it never shows a form.
- **The user leads.** A plan is a suggestion. Doing something else is never an error.
- **One session, hands-free.** From "start" to "done", nobody needs to touch the phone.
- **Everything counts.** Whatever the camera sees is saved, with or without a plan.
- **Real personality.** It remembers you, has opinions and is fun to train with.
- **Form beats reps.** When form breaks down, the buddy corrects it or ends the set. It never pushes for more bad reps.
- **Hype has a limit.** Pain or a warning sign always beats motivation.

## The main problem

The app is built around a plan. The vision is built around a live session.

Today there are two camera modes, and each has half of the vision:

| | Free camera (no plan) | Planned workout |
| --- | --- | --- |
| Works out the exercise by itself | Yes | No, it expects the planned one |
| Moves to a new exercise by itself | Yes | Only asks to switch to another exercise in today's plan |
| Saves sets | **No** | Yes |
| Records clips | **No** | Yes, browser only |
| Report and reel | **No** | Yes, basic |

The first job is to merge them into one session that detects freely **and** saves, records and reports.

## Gaps

**Distance:** *Near* = mostly extending what exists. *Medium* = a real new piece. *Far* = new technology, data or a major rebuild.

| # | Vision | Today | Missing | Distance |
| --- | --- | --- | --- | --- |
| 1 | One continuous session | Two separate modes. Free sets are thrown away after each rest. A session must belong to a planned workout | A session that starts empty and fills itself with whatever the camera sees | Medium |
| 2 | Shouts you through the last reps | Done for the free camera: no fixed stop, slowing reps are noticed and pushed. Planned workouts still stop at 10 | The same in planned workouts, and testing with real people | Near |
| 3 | Gets to know you by talking | Done for the basics: no sign-up, and the chat picks up name, goal, experience, equipment, injuries, days and times with fixed English word rules | Understanding looser wording and other languages with AI, and lasting memory beyond the profile | Medium |
| 4 | Gen Z buddy | Built for "busy desk workers". Office jokes. The AI is told "No jokes" in two of its three styles, and to stay soft and calm in the third | A new persona, wording, voice and look | Near for words, medium for voice |
| 5 | Sees the machine | Sees **only body joints**. It never looks at equipment | A vision model for machines, combined with the movement | Far |
| 6 | Knows any gym exercise | 10 exercises checked on real people. 29 more learned from animations or generated movements | Real gym recordings of many people, on machines | Far |
| 7 | Works in a busy gym | The free mode ignores how many people are seen. The planned mode warns, and drops the clip. The phone version cannot tell how many people there are | Lock on to the user and follow only them | Far |
| 8 | Suggests rest and what to do next | Free mode: always 60 seconds. Planned mode: the plan's fixed rest and order | Rest based on effort, and next-exercise ideas based on what was done | Medium |
| 9 | Full report | Done for the free camera: sets, reps, rest, form and effort from slowing down | Weights, and comparison with last time | Near |
| 10 | Records the session | Browser only. Keeps **one rep of about 3 seconds per set** and deletes the rest | Recording on phones while tracking, and keeping enough footage for a longer video | Far |
| 11 | Shareable video | Browser only. One template, best rep or whole workout | 30 s, 1 min and 2 min edits, music, beat-synced cuts and several styles | Far on phones |
| 12 | Hands-free voice | Listens after consent. Speech and free chat need the coach server | Testing with loud music and earphones, fast interruption, and a hosted server with accounts | Medium |
| 13 | Spots wrong form and corrects it | **Squats and push-ups work**, in both camera modes ([results](FORM_ALGORITHM.md)). For other exercises it only says when a rep was too small | The same for the other exercises, and a test with live people | Medium for the first 5, far for all |

### Details worth knowing

- **Form (13).** `FormTracker` in `packages/pose/src/engine.ts` checks these faults, and movement that is too fast:

  | Exercise | Faults it knows |
  | --- | --- |
  | Squat | Chest dropping |
  | Push-up | Hips sagging, hips too high |
  | Bicep curl | Elbow drifting, body swinging |
  | Shoulder press | Uneven arms, leaning to one side |
  | Lunge | Upper body leaning |
  | Dumbbell row | None yet, only too fast |

  This is the old checker. Squat now uses `packages/pose/src/form.ts` instead. Only its own tests and the unused `packages/pose/src/workout.ts` run it. The live counter marks every rep as clean. It uses fixed joint angles, which the code itself says only work exactly side-on, so it may correct people wrongly from other angles. Its accuracy on real people is not known.
- **What joints cannot show (13).** A rounded lower back, grip and foot pressure are hard or impossible to judge from body joints. Knees caving in needs a front view, while depth and back angle are clearest from the side. The buddy should say when it cannot judge, not guess.
- **How to correct (13).** One short cue at a time, the most important first: "Chest up!" Say it only when the fault lasts or repeats, and praise the fix. A correction goes before hype. Save faults per rep for the report.

- **Pushing (2).** Seconds per rep are already measured (`packages/pose/src/cameraSet.ts`), so slowing down can be detected without a new model. The 10-rep stop is `LIMITS.reps.aim` in `packages/config/src/index.ts`. Weight progression also depends on it, so both must change together.
- **Saving (1).** `AnyCounter` in `packages/pose/src/any.ts` already keeps a list of sets with start and end times. `LiveFind` replaces it after each rest, which loses them. `sessions.planned_workout_id` is required in the database, so free sessions need a migration or an automatically created workout.
- **Report (9).** Rest, seconds per rep and completion times are already saved for planned workouts. The summary page does not show them.
- **Music (11).** There is none, and reels are silent unless the coach's voice is added. Trending songs need a licence to be built into a video. Safer: ship licensed tracks and let users add trending sounds inside Instagram.
- **Filming (10).** Other people in the gym may be filmed. Automatic blurring or cropping is needed before full-session recording.
- **Training data (6).** The licence of the MM-Fit body positions is not stated. Ask its authors before selling the app (`training/README.md`).
- **Real-world testing.** The README says the camera has not been tested in a real gym or on a real phone. That is the biggest risk to the whole idea.

## What to keep

- On-device body tracking, exercise recognition and rep counting
- Free detection and counting (`AnyCounter`), the seed of the live session
- The local database and per-rep timing
- The form checker and its personal limits, as a starting point
- Voice commands, listening and the coach server
- Safety rules for pain and warning signs
- The reel renderer, as a base for better templates

## What to remove or push back

- ~~The sign-up form as the way in.~~ Done: only the health question is left, asked in the chat
- The plan as the centre of the app. Make it an optional suggestion
- The fixed 10-rep stop
- "Busy desk worker" wording and office jokes
- "How many reps was it?" and similar questions during a session. Save the best estimate, and let the user correct it by voice or at the end

## Order of work

1. **Prove it in a gym.** Test the current free camera on a real phone, on a tripod, in a real gym. Write down what fails.
2. **One live session.** Merge the two modes. Detect, count, save and move on, with no plan needed.
3. **The trainer.** Connect the form checker and speak corrections, starting with 5 exercises. Then remove the 10-rep stop, detect slowing reps, push the last ones and suggest rest. Form comes first, so it never pushes bad reps.
4. **The buddy.** New persona, sign-up by conversation, and memory.
5. **The report.** Form, intensity, gaps, timeline and progress.
6. **The video on phones.** Record while tracking, then edit with music and styles.
7. **Machines and more exercises.** Collect real gym data, including examples of bad form checked by a trainer, and add form rules and equipment recognition. Start collecting during step 1, because it takes longest.

Steps 2 and 3 make the USP real. Step 6 makes it spread.

## Decisions to make

1. **Phone or web first?** The vision needs a phone, but recording and reels only work in the browser.
2. **May camera pictures leave the phone?** A cloud vision model would be a quicker route to recognising machines. The app now promises that no camera picture leaves the device, so this would need clear consent.
3. **Which language and tone comes first?** For example English, Hinglish or Tanglish. It decides the persona and the voice.
