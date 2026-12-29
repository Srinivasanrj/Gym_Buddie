// Limits that can be tuned without touching the rules themselves.
export const LIMITS = {
  minAge: 18,
  // What a workout made by the AI may contain: least and most.
  custom: { sets: { beginner: 3, most: 5 }, reps: [5, 20], seconds: [15, 90], warmUp: [60, 300], rest: [15, 180], minutes: [3, 120], exercises: 10, sessions: 5 },
  reps: { aim: 10, least: 8 }, // a set stops at 10. Under 8 counts as too heavy
  resumeHours: 4, // a workout left open longer than this does not start by itself when the app opens
  cameraRest: 60, // seconds of rest before the buddy offers the next set, when there is no plan
  // Between two sets. hold: seconds without a new rep before rest is offered. Water comes back every waterAgain seconds. social: minutes to choose from.
  rest: { hold: 4, waterAgain: 120, social: [5, 7, 10], warnSeconds: 60 },
  // Seconds. first: after the page opens. every: between two looks at whether music is on, and everyMic when that takes the microphone. listen: how long the microphone listens. song: how long until it is looked up again, as the next song may be on. most: lookups in one workout.
  music: { first: 4, every: 15, everyMic: 90, listen: 8, song: 180, most: 15 },
  buddy: { first: 12, again: 22, most: 6 }, // seconds of quiet before the coach says something, and how often without an answer
  // Most strength days a week; further free days become mobility days.
  strengthDays: { beginner: 3, intermediate: 5 },
  warmUpMinMinutes: 15,   // shorter gym and home workouts skip the separate warm-up
  setupSeconds: 45,       // moving to an exercise and getting ready
  secondsPerRep: 4,
  gentleMaxMinutes: 15,
  lazyMinutes: 10,
  stretchMinutes: 5,
  // Usual smallest jump between weights. The user can change it in Settings.
  weightStep: { kg: { dumbbells: 2.5, machine: 5 }, lb: { dumbbells: 5, machine: 10 } },
  progress: {
    minRepsLeft: 1,       // reps still possible after every set before weight goes up
    bigJump: 0.2,         // above this, the same weight comes back a few times first
    bigJumpAfter: 3,      // workouts in a row with every rep done
    failedSessions: 2,    // in a row, at the same weight, before weight comes down
    reduceMin: 0.05,
    reduceMax: 0.1,
  },
  badDay: {
    minSessions: 3,       // earlier workouts with the exercise before anything is compared
    repDrop: 0.25,
    minRepsFewer: 2,
    easyRepsLeft: 3,      // stopping with this many left was a choice, not a struggle
    restRatio: 1.75,
    restExtraSeconds: 60,
    longRests: 2,
    ignoreRestOver: 900,  // the user was interrupted
    sameCause: 3,         // answers of one kind before the coach may guess it
    extraRestSeconds: 30,
    lighterBy: 0.1,
  },
  routine: {
    learnAfter: 3,        // workouts on the same weekday before their own times replace the answer from sign-up
    remember: 8,          // only the latest ones count, so a new habit is picked up
    lateMinutes: 15,      // how long after the usual time before the user is asked
  },
  reminders: {
    maxPerDay: 2,
    daysAhead: 7,         // nothing is sent to someone who has not opened the app for a week
    snoozeMinutes: 30,
    missedInARow: 2,      // the same weekday missed this often before the coach offers another day
    askAgainDays: 14,
  },
  chat: {
    replyMaxWords: 80,    // the coach is asked for under 40; anything past this is thrown away
    messageMaxChars: 500,
    history: 10,          // earlier messages sent along with a new one
  },
  reel: {
    sameSize: 0.05,       // reps within 5% of the fullest one count as equally full
    clipHours: 24,        // clips are kept this long after the set, to make a reel from
    before: 0.4, after: 0.6, // seconds shown around the best rep
    maxRepSeconds: 8,
    exercises: 5,         // at most this many in one reel
    best: { most: 6, few: 3, clear: 0.7 }, // the reel of best clips: at most and at least this many when there are enough, and the share of the body that has to be seen
  },
  photoEveryDays: 14,
} as const;
