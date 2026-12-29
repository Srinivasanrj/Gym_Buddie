import { Moving, MOVES, type Landmark } from '@coachmate/pose';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HomeView } from './useHome';

const NAG = 5000; // milliseconds of waiting before it is said aloud, once in a set
type Watch = { exerciseId: string; eyes: Moving; at: number | null; wall: number };

// In a workout led by voice, the count only goes on while the user does it. It waits when they stand still or are not there.
// Held exercises and stretches only need somebody in view. trust: the user said to carry on, so it does not wait any more in this workout.
export function useFollow(workout: string | null, tell: (text: string) => void) {
  const [waiting, setWaiting] = useState<'still' | 'gone' | null>(null), view = useRef<HomeView | null>(null), speak = useRef(tell), paused = useRef(false);
  const watch = useRef<Watch | null>(null), begun = useRef({ set: '', at: 0, wall: 0 }), told = useRef(''), trusted = useRef<string | null>(null), since = useRef(0);
  useEffect(() => { speak.current = tell; });
  const frame = useCallback((landmarks: readonly Landmark[], aspect: number, t: number) => {
    const id = view.current?.exerciseId;
    if (!id) { watch.current = null; return; }
    if (watch.current?.exerciseId !== id) watch.current = { exerciseId: id, eyes: new Moving(id), at: null, wall: 0 };
    watch.current.eyes.frame(landmarks, aspect, t); watch.current.at = t; watch.current.wall = Date.now();
  }, []);
  // What is on now. The clock is stopped by its owner while this waits.
  const follow = (v: HomeView | null, held: boolean) => { view.current = v; paused.current = held; };
  useEffect(() => {
    if (workout === null) return;
    const look = () => {
      const v = view.current, w = watch.current, wall = Date.now();
      if (!v?.work || trusted.current === workout) { setWaiting(null); since.current = 0; return; }
      if (paused.current) return;
      const seen = w && w.at !== null && w.exerciseId === v.exerciseId ? w : null, t = seen ? seen.at! + (wall - seen.wall) / 1000 : 0; // the clock of the camera
      if (begun.current.set !== v.set) begun.current = { set: v.set, at: seen ? t : 0, wall };
      const gone = !seen ? wall - begun.current.wall > MOVES.gone * 1000 : t - seen.eyes.seen > MOVES.gone;
      const still = v.work === 'reps' && (!seen || seen.eyes.moved < begun.current.at || t - seen.eyes.moved > MOVES.stopped);
      const next = gone ? 'gone' : still ? 'still' : null;
      setWaiting(next);
      if (!next) { since.current = 0; return; }
      since.current ||= wall;
      if (wall - since.current > NAG && told.current !== v.set) { told.current = v.set; speak.current(next === 'gone' ? 'I can’t see you, so I am waiting. Step into view, or tap Carry on.' : 'I am waiting for you. Start moving, and I count with you.'); }
    };
    const timer = setInterval(look, 100);
    return () => { clearInterval(timer); setWaiting(null); view.current = null; watch.current = null; since.current = 0; told.current = ''; trusted.current = null; };
  }, [workout]);
  return { waiting, frame, follow, trust: useCallback(() => { trusted.current = workout; setWaiting(null); }, [workout]) };
}
