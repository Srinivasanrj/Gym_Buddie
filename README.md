# Gym Coach (React Native: Android, iOS and web)

Counts reps and checks form through the camera. Built with Expo SDK 58. Pose detection runs on the device.

On phones it needs its own build: Expo Go cannot load the pose library.

## Run in a browser

    npm run web         # on this computer, with the camera
    npm run build:web   # writes a website to dist/

Browsers only allow the camera on localhost or HTTPS, so host `dist/` on an HTTPS address.
The browser downloads the pose library and model from jsDelivr and Google when a workout starts.

## Install on an Android phone

Without Android Studio (needs a free Expo account):

    npx eas-cli@latest login
    npx eas-cli@latest build --platform android --profile preview

Open the link it prints on the phone and install the APK.

With Android Studio, and the phone connected by USB:

    npm run android

## Develop

    npm test
    npm run typecheck

- `src/engine.ts`: exercises, form rules and their limits
- `src/workout.ts`: sets, rest, cues and what is spoken
- `src/coach.ts`: weekly view and advice
- `src/PoseStage.tsx`: camera on phones
- `src/PoseStage.web.tsx`: camera in browsers
