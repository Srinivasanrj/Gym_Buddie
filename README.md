# Gym Buddie

A personal gym coach for busy desk workers. It runs on Android, iOS and the web from one codebase.
The app name is set in `packages/config/src/app.json`.

Gym Buddie does not replace a doctor, a trainer or a spotter.

The app is being rebuilt around agents, one phase at a time.

## What works now (Phases 1 to 4)

- **Opens with the camera:** no sign-up and no questions. It names the exercise, counts aloud to 10, says to rest, and starts the next set by itself after 1 minute. These sets are not saved. The questions come only after a tap on "Make a plan"
- **Gym workouts stay on the camera page.** There is no form. The camera counts each set, saves it, runs the rest and starts the next set. The weight is a small control over the picture, can be said ("20 kilos"), or is read from a dumbbell. A question comes up only when something is unclear, such as a missing weight or an exercise whose counting is new. Without a camera, the same page works and the user enters the reps.
- **A friend that talks:** on the camera page the voice is on from the start, with a small button to turn it off. It jokes when nothing happens, from hand-written lines, and goes quiet after a while. Browsers keep any page silent until the first touch. After a tap on "Talk" and a yes to the AI and the microphone, it also listens and answers, in Sarvam's voice and in chat bubbles. "I feel lazy today" gets a saved answer and a button for the short workout. That workout runs on the same page, led by voice and saved with a profile; without one it is only easy movement. The microphone stays on until it ends: "pause", "continue", "skip" and "end the workout" work without AI, and sound leaves the device only while somebody talks The microphone stays on until "Mic off" or until the page is left, and a clear "yes" starts the workout that was offered. Danger words open the safety page before any AI is asked
- The plan is for the gym. Home and office workouts show up only after "Not going to the gym" on Home, on days marked "Not at the gym", or when the coach is told about a lazy or busy day
- Three tabs. Home shows today's workout and one Start button. Coach is the chat. Profile holds everything else
- Sign-up with an age check, a health check, injuries, equipment, free days and usual gym time, and a plan for two weeks
- **Coach in 10 Indian languages:** in Settings, pick Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi or Odia. Sarvam Translate puts the coach's workout lines into it and Bulbul says them
- **10 reps, then rest:** the camera stops each set at 10 reps, says "10 reps. Take rest.", saves it and starts the rest timer. Exercises done one side at a time get 10 on each side. The weight goes up when every set reaches 10; when the next weight is more than 20% heavier, only after three such workouts in a row
- Simple logging: large plus and minus buttons, a rest timer, and "Fix last set"
- **Safety Agent:** pain stops the exercise. Chest pain, fainting, dizziness or trouble breathing stops training and advises urgent help
- **Routine Agent:** after 3 workouts on the same weekday it uses the middle start time instead of the answer from sign-up. Reminders are set ahead on the phone, 15 minutes after that time, at most 2 a day, and cleared when a workout starts
- **Motivation Agent:** "It's your gym time. Coming today?" opens the chat. Lazy, busy and tired each get a smaller offer, with no AI needed
- **Coach chat:** type, speak or tap. Free conversation uses Sarvam AI through the Vercel AI SDK (`useChat` in the app, `generateText` on the server), only after the user agrees
- **Sarvam voice:** it understands and speaks English, Hindi, Tamil and mixed speech. If it is slow or offline, the device's own voice and hand-written coach phrases take over
- **Steps in 10 Indian languages:** Sarvam Translate shows how to do each exercise in Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi or Odia, with the English line under it
- **Spoken workout notes:** say how a workout felt. Sarvam Dictate writes it down without the "um"s, you check it, and the coach remembers it
- **Bring a trainer's plan:** Sarvam Document AI reads a photo of a written plan. Its exercises go into your week only where the fixed safety rules allow them, and only after you agree
- **A second look at every message:** Sarvam Prism checks for danger and sorts each message as lazy, busy, tired or in pain. Pain never gets a button that starts a workout
- **AI choices:** the coach can suggest other exercises for the planned weeks. It picks only from what the rules allow, the user sees every change first, and sets, reps, rest and weights stay with the rules
- **How-to figure:** a small moving figure in the corner of every exercise. Tap it to pause
- **Voice-guided short workouts:** 10 minutes at home, 3 at a desk, or a light stretch. One tap, then hands-free. The voice sets the pace and does not see the user, so these sets never change records or weights
- **Reels (browser only):** a short upright video of the best rep or the whole workout, made with Remotion inside the browser. The user saves or shares it, and the app never posts anything
- Progress, records, history, routine, photos, measurements, data download and deletion, all stored on the device

Not built yet: noticing arrival at the gym by location,
the full Condition, Progress and Rest Agents (5), accounts and sync, and reels in the phone app.
The web version cannot send reminders.

Not tested yet: the camera in a real gym, weight reading with real dumbbells, and a real phone (camera, reminders, microphone and voice).
Tested with the real Sarvam service: coach chat in Hindi and Tamil, speech to text (with a generated voice, not a person) and the coach's voice. Exercise suggestions and AI summaries have only been tested with a stand-in.
The voice still needs a test in a noisy gym in English, Tamil, Hindi and mixed speech, and a native speaker should check the Hindi and Tamil emergency words in `packages/rules/src/chat.ts`.

## Run it

```bash
npm install
npm run web      # in a browser
npm start        # then open it on a phone with a development build
```

A development build is made with `npx expo run:android`, `npx expo run:ios` (needs a Mac), or `npx eas-cli@latest build --profile development`, from `apps/mobile`.

### The coach server

Free conversation, Sarvam's voice, plan suggestions and AI summaries need the server and a Sarvam key. Everything else in the app works without them.
Copy `apps/server/.env.example` to `apps/server/.env`, add your key there, then:

```bash
npm run coach
```

The key stays on the server and `.env` is ignored by git. The app finds the server on the computer that runs `npm start`;
for a phone on the same Wi-Fi set `HOST=0.0.0.0`. For a hosted server, build the app with `EXPO_PUBLIC_COACH_URL`.
There are no accounts yet, so do not put this server on the public internet: it only limits requests by address and by day.

Model names, voices, prices and daily limits are in `apps/server/src/config.ts`. Models can also be set in `.env`.

| Job | Model |
| --- | --- |
| Coach chat | `sarvam-105b-conversations` |
| Coach voice in other languages | `sarvam-translate:v1`, then Bulbul (`bulbul:v3`, or `bulbul:v4-flash` for Hindi and Tamil) |
| Reel caption | Token Factory (`glm5.3-flash`), checked by the rules in English, then translated by `sarvam-translate:v1` |
| Reel voice in other languages | Content Studio dubbing, sound only, at most 10 a day |
| Exercise suggestions and summaries | `sarvam-105b`, strict JSON, every result checked again by the rules |
| Speech to text | `saaras:v4`, live, `codemix` |
| Exercise steps in another language | `sarvam-translate:v1`. Each exercise is translated once for each language while the server runs |
| Workout notes | Sarvam Dictate, `/v2/dictate`, up to 30 seconds, with the exercise names as vocabulary |
| Reading a written plan | Document AI Extract, `sarvam-vision-v1`, matched to the app's own exercise list |
| Sorting chat messages | `sarvam-prism`, at the same time as the reply. If it is down, the chat works without it |
| Text to speech | `bulbul:v4-flash`, streamed. Fixed phrases are bought once and kept in `apps/server/data/voice` and on the device |

`npm run usage` shows tokens, audio minutes, characters and rupees for each workout. The log is `apps/server/data/usage.jsonl` and holds no words.

**Before real users:** Sarvam keeps data until you set a limit. In its dashboard, open Settings, Workspace, Data policy and set the shortest time.

Sarvam never gets video, camera pictures, body measurements or health answers. It gets a photo only when the user picks one of a written plan. Email addresses, phone numbers and the user's name are taken out of written messages,
but a name said aloud cannot be taken out before Sarvam hears it. Counting, weights and safety never use it.

Not used: Voice Agents (they are phone lines, set up in the Sarvam console) and Cowork (no public API found).
The coach's voice in all 10 Indian languages, reel captions, and reel dubbing into Tamil and Hindi were tested with the real Sarvam service. Dubbing into the other 8 languages has not been tried. Talking on the camera page has only been tested with a stand-in for Sarvam.

### The camera

In a workout, the camera counts every exercise that has reps. It checks where you stand, counts aloud, notices when
the set is over and saves it. If it could not see the whole set, or the exercise was not yet checked on real people, it asks if the number is right. On a slow or hot device it warns and asks too, and at 15% battery it asks before starting.
You can always count by hand or use **Fix last set**.
It only runs during a set, and no picture leaves the device. It records only if the user said yes to clips for reels.

Bodies are found on the device by MediaPipe: in the browser from the app's own address, on phones through
`react-native-pose-detection`. Its usage reports to Google are switched off, by `apps/mobile/scripts/get-pose.mjs` for the
browser and `apps/mobile/plugins/no-usage-reports.js` for Android. The first script runs by itself before `npm run web`.
Browsers only allow the camera on `localhost` or an `https` address.

**Exercise model.** A small network (94,000 numbers, 96 KB, about 3 ms a look on a computer) looks at the last 3 seconds of body positions and says which exercise it sees. It runs on the device.
It knows squat, push-up, shoulder press, lunge, dumbbell row, bicep curl, sit-up, triceps extension, side raise and jumping jack. It looks 5 times a second. First it shows a guess, such as "Maybe: Squat". Once the average of 4 looks is at least 85% sure, it gives the name. Only a sure name is acted on. Curls with one arm are often not named.
If you do another exercise from today's workout, it asks once whether to switch. If you start without waiting, the reps before that still count.
A second, bigger network (140,000 numbers) also knows 29 **new names that are not checked on real people yet**. 19 were learned from 3D animations of one body ([SportsReflector](https://sportsreflector.com/animations), CC BY 4.0, changed for training; plank from a drawn pose): leg press, leg curl, leg extension, chest press machine, lat pulldown, seated cable row, deadlift, bench press, glute bridge, plank, calf raise, pull-up, dip, triceps pushdown, rear fly, front raise, chest fly, Russian twist and mountain climber. 10 were learned from movements built from the app's own exercise steps (`training/made.py`), because there are no open recordings: dead bug, reverse snow angel, seated knee lift, march in place, walking, neck turn, seated back turn, hip stretch, band pull-apart and desk push-up. The camera test marks them "new". Workouts use this network only for exercises the first one does not know. It does not know the shoulder blade squeeze, because that movement is too small to see.

**Counting.** Every exercise with reps has its own counting rule (`packages/pose/src/counter.ts`): 23 of the 30 exercises in the app, and 33 of the 39 names. The other 7 exercises in the app are timed. Ten rules were checked on real people. For the others the app always asks "I counted 10. Is that right?". Calf raise is the weakest, because the movement is so small.
The camera test, "Which exercise", names what it sees and counts it, including the reps done before the name was clear.
The feet do not have to be in the picture for squats, chair squats and lunges: then the height of the shoulders is used. Hips and arms may be just below the edge. A workout starts counting after two reps in a row, even if the place is not perfect. In these cases the app asks about the number.
For dead bug and seated knee lift every leg counts, as with lunges. A mountain climber counts once for both legs.

Measured on 3 workouts that were not used for training (MM-Fit; see `training/README.md`):

| | Result |
| --- | --- |
| Exercise recognised | 90 of 90 sets, no wrong names |
| Sure within the first rep | 83% of sets, and all by the second |
| The same, with imitated webcams: close, low, from the side, legs out of view | 77 to 81%, and 97 to 99% by the second |
| False names while resting | 2 in 95 minutes. With an imitated close camera and no legs in view: 14 |
| From real video of one of them, with the app's own body tracker | 30 of 30 sets recognised. 180 of 180 reps counted during 18 sets, and 1 extra rep after 3 of the sets, while getting up or putting weights down |

Naming and counting together, without being told the exercise:

| | Right name | Exact count | Within 1 rep |
| --- | --- | --- | --- |
| The same 3 workouts, 90 sets of 10 exercises | 100% | 93% | 100% |
| Real video of one of them, 30 sets | 100% | 97% | 100% |
| Animations the counting rules were not chosen on, 108 films of 17 exercises (drawn, not real people) | 98% | 77% | 85% |

The last row is easier than real life for the names, because the network was trained on those animations. Machine chest flies, dips and curtsy lunges were counted worst.
For the names, the bigger network was sure within the first rep in 78 to 83% of real sets, always by the second, and gave 1 to 6 false names in 95 minutes of rest.

These people trained in one room with one camera. A real gym, with other people, machines and other angles, will be worse. It has not been tested there.
On the 15 to 18 workouts used for choosing the counting rules, push-ups were the weakest: from the front 17 of 559 reps were wrong.

**Reading the weight.** Before the first set, hold the number on the dumbbell inside the box. At least 4 pictures must agree.
A clear number with "kg" or "lb" is used at once and said aloud. The app asks "Is this 25 kg?" when there is no unit, when the number is easily
mistaken (25 for 2.5, 6 for 9), or when it is far from the expected weight. After 12 seconds without a number it offers the expected weight instead.
It reads one dumbbell. It does not add up plates on a bar.

The browser reads with PaddleOCR's models on ONNX Runtime, from the app's own address. iPhones use Apple's reader and Android uses ML Kit, both on the phone;
these need a new development build. Each set stores who chose the weight, how sure the reading was, whether the whole set was seen, and the seconds for each rep.

**The accuracy in a real gym is not known yet.** Weight reading has only been tested with drawn dumbbells.
Of 52 clear drawings 45 were read fully, and none was read wrong without a question. Of 52 hard ones (small, blurred or tilted) only 13 were read fully, and 1 was read wrong
without a question. That is for single pictures; the app needs 4 that agree. To measure it, open Profile,
Settings, **Test the camera**. Choose which exercise, one of six movements, or reading weights. It works live, with gym videos for exercises and with photos for weights, and compares the result with yours. It passes with 15 or more
pictures a second, the body fully visible 90% of the time, and at most 1 rep miscounted. The test is in development
builds, and in web builds made with `EXPO_PUBLIC_CAMERA_TEST=1`.

## Reels

The user is asked once whether to record clips. Then each set is recorded in the browser, the best rep is cut out (about 3 seconds), and the rest is thrown away.
Nothing is kept from a set in which someone else was seen. Clips are deleted after 24 hours, the next time the app is open. Finished reels stay until the user deletes them.

- **Best rep:** the fullest movement of the set, and among equally full ones, the one closest to the pace of the set. It is no judgement about form or safety
- **Best workout:** most new records, then most weight moved (weight × reps), then most reps. A first workout has no records
- Workouts stopped for pain or a warning sign never become a reel. Exercises without a clip show the app's own drawing
- The rules are in `packages/rules/src/reel.ts`, the reel in `apps/mobile/src/platform/ReelStudio.web.tsx`

The video is made in the browser and not on a server, so it never leaves the device. This needs Chrome or Edge 94, Firefox 130 or Safari 26, or newer. Only Chrome on Windows has been tested.
[Remotion](https://www.remotion.dev/docs/license) is free for one person and for companies of up to 3 people; larger ones need their own licence. For each video it tells remotion.pro that one was made, from which website and IP address. The app says so on the reel page.

## Check it

```bash
npm test
npm run typecheck
npm run lint
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `apps/mobile/src/app` | Screens (Expo Router) |
| `apps/mobile/src/db` | Database tables, and every read and write |
| `apps/mobile/src/features` | Chat, voice-guided workouts, reminders and the workout player |
| `apps/server` | The coach server: Sarvam chat, planning, summaries and voice |
| `packages/agents` | The Safety, Routine and Motivation Agents, the Coordinator and the event types |
| `packages/rules` | Safety, planning, weights, usual gym time, voice cues, Bad Day Detection and coach wording. Fixed, tested rules with no AI |
| `packages/exercises` | The 30 exercises |
| `packages/config` | App name and limits |
| `packages/pose` | Exercise recognition, rep counting, the position check, camera sets and the camera test |
| `training` | How the exercise model was trained. The data is not included |

## Hosting the web version

Expo's SQLite guide asks web hosts to send these two headers. Only SQLite's synchronous calls depend on them,
and this app uses the asynchronous ones, but send them anyway to stay on the supported setup:

```
Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Opener-Policy: same-origin
```

`npm run build:web` and `npm run serve:web` in `apps/mobile` build the site and serve it that way on port 8091.
Browser data belongs to one browser, and clearing site data deletes it.
