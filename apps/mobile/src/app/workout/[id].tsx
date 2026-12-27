import { Redirect } from 'expo-router';

// Workouts run on the camera page. Older links still find it.
export default function OldWorkout() { return <Redirect href="/camera?go=1" />; }
