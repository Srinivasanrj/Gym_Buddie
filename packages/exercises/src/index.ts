export * from './moves.ts';
export type Place = 'gym' | 'home' | 'office';
export type Equipment = 'dumbbells' | 'band' | 'bench' | 'machine';
export type Pattern = 'legs' | 'hinge' | 'push' | 'pull' | 'core' | 'mobility' | 'warmup';
export type BodyArea = 'neck' | 'shoulder' | 'wrist_elbow' | 'lower_back' | 'hip' | 'knee' | 'ankle';

export type Exercise = {
  id: string;
  name: string;
  places: Place[];
  needs: Equipment[];
  pattern: Pattern;
  muscles: string;
  avoidFor: BodyArea[];        // left out of plans when the user reports a problem here
  measure: 'reps' | 'seconds';
  usesWeight: boolean;
  perSide?: boolean;
  gentle?: boolean;            // safe enough to offer while waiting for a doctor's advice
  steps: string[];
};

const ANY: Place[] = ['gym', 'home', 'office'];

export const EXERCISES: Exercise[] = [
  // Gym
  { id: 'leg-press', name: 'Leg press', places: ['gym'], needs: ['machine'], pattern: 'legs', muscles: 'Thighs, glutes', avoidFor: ['knee', 'hip', 'lower_back'], measure: 'reps', usesWeight: true,
    steps: ['Sit with your back flat against the pad and feet shoulder-width apart.', 'Bend your knees until they reach about a right angle.', 'Push through your whole foot. Stop just before your knees lock.'] },
  { id: 'leg-curl', name: 'Leg curl machine', places: ['gym'], needs: ['machine'], pattern: 'hinge', muscles: 'Back of thighs', avoidFor: ['knee'], measure: 'reps', usesWeight: true,
    steps: ['Line up your knees with the pivot of the machine.', 'Curl your heels in smoothly.', 'Take two seconds to return.'] },
  { id: 'chest-press', name: 'Chest press machine', places: ['gym'], needs: ['machine'], pattern: 'push', muscles: 'Chest, shoulders, triceps', avoidFor: ['shoulder', 'wrist_elbow'], measure: 'reps', usesWeight: true,
    steps: ['Set the seat so the handles are level with mid-chest.', 'Press forward with your shoulders down.', 'Return slowly until you feel a light stretch.'] },
  { id: 'lat-pulldown', name: 'Lat pulldown', places: ['gym'], needs: ['machine'], pattern: 'pull', muscles: 'Upper back, biceps', avoidFor: ['shoulder', 'neck'], measure: 'reps', usesWeight: true,
    steps: ['Hold the bar a little wider than your shoulders.', 'Pull it to your upper chest, elbows pointing down.', 'Let it rise slowly. Never pull it behind your neck.'] },
  { id: 'cable-row', name: 'Seated cable row', places: ['gym'], needs: ['machine'], pattern: 'pull', muscles: 'Middle back, biceps', avoidFor: ['lower_back', 'wrist_elbow'], measure: 'reps', usesWeight: true,
    steps: ['Sit tall with knees slightly bent.', 'Pull the handle to your stomach and squeeze your shoulder blades.', 'Reach forward slowly without rounding your back.'] },
  { id: 'treadmill-walk', name: 'Easy treadmill walk', places: ['gym'], needs: ['machine'], pattern: 'warmup', muscles: 'Whole body', avoidFor: ['ankle', 'knee', 'hip'], measure: 'seconds', usesWeight: false,
    steps: ['Start slowly and clip on the safety key.', 'Walk at a pace where you can still talk easily.', 'Slow down before you step off.'] },
  // Gym or home, with dumbbells
  { id: 'goblet-squat', name: 'Goblet squat', places: ['gym', 'home'], needs: ['dumbbells'], pattern: 'legs', muscles: 'Thighs, glutes, core', avoidFor: ['knee', 'hip', 'lower_back', 'wrist_elbow'], measure: 'reps', usesWeight: true,
    steps: ['Hold one dumbbell upright against your chest.', 'Sit down between your heels with your chest up.', 'Stand up by pushing through your whole foot.'] },
  { id: 'romanian-deadlift', name: 'Dumbbell Romanian deadlift', places: ['gym', 'home'], needs: ['dumbbells'], pattern: 'hinge', muscles: 'Back of thighs, glutes', avoidFor: ['lower_back', 'hip'], measure: 'reps', usesWeight: true,
    steps: ['Stand tall with the dumbbells in front of your thighs.', 'Push your hips back with a flat back until you feel a stretch.', 'Squeeze your glutes to stand up.'] },
  { id: 'dumbbell-bench-press', name: 'Dumbbell bench press', places: ['gym', 'home'], needs: ['dumbbells', 'bench'], pattern: 'push', muscles: 'Chest, triceps', avoidFor: ['shoulder', 'wrist_elbow'], measure: 'reps', usesWeight: true,
    steps: ['Lie back with both feet flat on the floor.', 'Lower the dumbbells to the sides of your chest.', 'Press up until your arms are nearly straight.'] },
  { id: 'dumbbell-shoulder-press', name: 'Dumbbell shoulder press', places: ['gym', 'home'], needs: ['dumbbells'], pattern: 'push', muscles: 'Shoulders, triceps', avoidFor: ['shoulder', 'neck', 'wrist_elbow', 'lower_back'], measure: 'reps', usesWeight: true,
    steps: ['Start with the dumbbells at shoulder height.', 'Press up without leaning back.', 'Lower slowly to your shoulders.'] },
  { id: 'dumbbell-row', name: 'One-arm dumbbell row', places: ['gym', 'home'], needs: ['dumbbells'], pattern: 'pull', muscles: 'Upper back, biceps', avoidFor: ['lower_back', 'wrist_elbow'], measure: 'reps', usesWeight: true, perSide: true,
    steps: ['Rest one hand on a bench or sturdy chair, back flat.', 'Pull the dumbbell towards your hip.', 'Lower it slowly until your arm is straight.'] },
  { id: 'bicep-curl', name: 'Bicep curl', places: ['gym', 'home'], needs: ['dumbbells'], pattern: 'pull', muscles: 'Biceps', avoidFor: ['wrist_elbow'], measure: 'reps', usesWeight: true,
    steps: ['Stand tall with your elbows by your sides.', 'Curl the weights up without swinging.', 'Take two seconds to lower them.'] },
  // Home or gym, no equipment
  { id: 'bodyweight-squat', name: 'Bodyweight squat', places: ['home', 'gym'], needs: [], pattern: 'legs', muscles: 'Thighs, glutes', avoidFor: ['knee', 'hip'], measure: 'reps', usesWeight: false,
    steps: ['Stand with feet shoulder-width apart.', 'Sit back and down as far as is comfortable.', 'Push through your whole foot to stand.'] },
  { id: 'reverse-lunge', name: 'Reverse lunge', places: ['home', 'gym'], needs: [], pattern: 'legs', muscles: 'Thighs, glutes', avoidFor: ['knee', 'ankle', 'hip'], measure: 'reps', usesWeight: false, perSide: true,
    steps: ['Step one foot back and lower your back knee.', 'Keep your front heel on the floor.', 'Push through the front foot to stand up.'] },
  { id: 'glute-bridge', name: 'Glute bridge', places: ['home', 'gym'], needs: [], pattern: 'hinge', muscles: 'Glutes, back of thighs', avoidFor: ['neck'], measure: 'reps', usesWeight: false,
    steps: ['Lie on your back with knees bent and feet flat.', 'Lift your hips until your body is straight from knees to shoulders.', 'Pause, then lower slowly.'] },
  { id: 'push-up', name: 'Push-up', places: ['home', 'gym'], needs: [], pattern: 'push', muscles: 'Chest, triceps, core', avoidFor: ['shoulder', 'wrist_elbow'], measure: 'reps', usesWeight: false,
    steps: ['Hands a little wider than your shoulders. Drop to your knees if you need to.', 'Lower your chest with your body in one line.', 'Push the floor away.'] },
  { id: 'reverse-snow-angel', name: 'Reverse snow angel', places: ['home', 'gym'], needs: [], pattern: 'pull', muscles: 'Upper back, shoulders', avoidFor: ['shoulder', 'neck', 'lower_back'], measure: 'reps', usesWeight: false,
    steps: ['Lie face down with your forehead on a towel.', 'Lift your arms slightly and sweep them from your hips to your head.', 'Sweep back slowly without lifting your chest high.'] },
  { id: 'plank', name: 'Forearm plank', places: ['home', 'gym'], needs: [], pattern: 'core', muscles: 'Core, shoulders', avoidFor: ['shoulder', 'lower_back', 'wrist_elbow'], measure: 'seconds', usesWeight: false,
    steps: ['Rest on your forearms and toes, or on your knees.', 'Keep a straight line from head to heels.', 'Breathe normally. Stop when your hips start to drop.'] },
  { id: 'dead-bug', name: 'Dead bug', places: ['home', 'gym'], needs: [], pattern: 'core', muscles: 'Deep core', avoidFor: ['hip', 'neck'], measure: 'reps', usesWeight: false, perSide: true,
    steps: ['Lie on your back, arms up, knees above your hips.', 'Lower one arm and the opposite leg slowly.', 'Keep your lower back on the floor. Swap sides.'] },
  // Home or office, with a band
  { id: 'band-row', name: 'Band row', places: ['home', 'office'], needs: ['band'], pattern: 'pull', muscles: 'Middle back, biceps', avoidFor: ['wrist_elbow'], measure: 'reps', usesWeight: false,
    steps: ['Loop the band around your feet or something that cannot move.', 'Pull your elbows back and squeeze your shoulder blades.', 'Return slowly and keep some tension.'] },
  { id: 'band-pull-apart', name: 'Band pull-apart', places: ['home', 'office'], needs: ['band'], pattern: 'pull', muscles: 'Upper back, rear shoulders', avoidFor: ['shoulder', 'wrist_elbow'], measure: 'reps', usesWeight: false,
    steps: ['Hold the band at chest height with straight arms.', 'Pull it apart until it touches your chest.', 'Return slowly.'] },
  // Office
  { id: 'chair-squat', name: 'Sit to stand', places: ['office', 'home'], needs: [], pattern: 'legs', muscles: 'Thighs, glutes', avoidFor: ['knee', 'hip'], measure: 'reps', usesWeight: false,
    steps: ['Sit at the front of a chair that cannot roll.', 'Stand up without using your hands if you can.', 'Sit back down slowly.'] },
  { id: 'calf-raise', name: 'Standing calf raise', places: ['office', 'home'], needs: [], pattern: 'legs', muscles: 'Calves', avoidFor: ['ankle'], measure: 'reps', usesWeight: false,
    steps: ['Hold a desk or wall for balance.', 'Rise onto your toes.', 'Pause, then lower slowly.'] },
  { id: 'desk-push-up', name: 'Desk push-up', places: ['office', 'home'], needs: [], pattern: 'push', muscles: 'Chest, triceps', avoidFor: ['shoulder', 'wrist_elbow'], measure: 'reps', usesWeight: false,
    steps: ['Use a heavy desk or counter that cannot slide.', 'Hands on the edge, body in one line.', 'Lower your chest to the edge and push away.'] },
  { id: 'seated-knee-lift', name: 'Seated knee lift', places: ['office', 'home'], needs: [], pattern: 'core', muscles: 'Lower core, hips', avoidFor: ['hip', 'lower_back'], measure: 'reps', usesWeight: false, perSide: true,
    steps: ['Sit tall at the front of your chair.', 'Lift one knee without leaning back.', 'Lower it slowly and swap.'] },
  // Mobility and warm-up, any place
  { id: 'march-in-place', name: 'March in place', places: ANY, needs: [], pattern: 'warmup', muscles: 'Whole body', avoidFor: ['ankle', 'knee', 'hip'], measure: 'seconds', usesWeight: false, gentle: true,
    steps: ['March at an easy pace and swing your arms.', 'Keep it light enough to talk.', 'Hold on to something if you need balance.'] },
  { id: 'shoulder-blade-squeeze', name: 'Shoulder blade squeeze', places: ANY, needs: [], pattern: 'mobility', muscles: 'Upper back, posture', avoidFor: [], measure: 'seconds', usesWeight: false, gentle: true,
    steps: ['Sit or stand tall with your arms relaxed.', 'Gently draw your shoulder blades together for three seconds.', 'Relax and repeat.'] },
  { id: 'neck-turn', name: 'Slow neck turn', places: ANY, needs: [], pattern: 'mobility', muscles: 'Neck', avoidFor: ['neck'], measure: 'seconds', usesWeight: false, gentle: true,
    steps: ['Look slowly over one shoulder, only as far as is comfortable.', 'Hold for two breaths.', 'Return to the middle and swap.'] },
  { id: 'seated-back-turn', name: 'Seated upper back turn', places: ANY, needs: [], pattern: 'mobility', muscles: 'Upper back', avoidFor: ['lower_back'], measure: 'seconds', usesWeight: false, gentle: true,
    steps: ['Sit tall with your arms crossed on your chest.', 'Turn your chest slowly to one side.', 'Breathe out, return and swap.'] },
  { id: 'hip-stretch', name: 'Standing hip stretch', places: ANY, needs: [], pattern: 'mobility', muscles: 'Front of hips', avoidFor: ['hip', 'knee'], measure: 'seconds', usesWeight: false, gentle: true,
    steps: ['Hold a desk or wall and step one foot back.', 'Tuck your hips under until you feel a gentle stretch.', 'Hold, breathe and swap sides halfway.'] },
];

// Known to the camera only. They are never put in a plan.
const seen = (id: string, name: string, pattern: Pattern, muscles: string): Exercise => ({ id, name, places: [], needs: [], pattern, muscles, avoidFor: [], measure: 'reps', usesWeight: false, steps: [] });
export const SEEN: Exercise[] = [
  seen('sit-up', 'Sit-up', 'core', 'Core'), seen('triceps-extension', 'Triceps extension', 'push', 'Triceps'), seen('side-raise', 'Side raise', 'push', 'Shoulders'), seen('jumping-jack', 'Jumping jack', 'warmup', 'Whole body'),
  seen('leg-extension', 'Leg extension', 'legs', 'Thighs'), seen('pull-up', 'Pull-up', 'pull', 'Upper back, biceps'), seen('dip', 'Dip', 'push', 'Chest, triceps'), seen('triceps-pushdown', 'Triceps pushdown', 'push', 'Triceps'),
  seen('rear-fly', 'Rear fly', 'pull', 'Rear shoulders'), seen('front-raise', 'Front raise', 'push', 'Shoulders'), seen('chest-fly', 'Chest fly', 'push', 'Chest'), seen('russian-twist', 'Russian twist', 'core', 'Core'), seen('mountain-climber', 'Mountain climber', 'core', 'Core, whole body'),
];
// The camera cannot see the weight or the exact variant, so the plainest name is used.
const FROM_CAMERA: Record<string, string> = {
  squat: 'bodyweight-squat', pushup: 'push-up', press: 'dumbbell-shoulder-press', lunge: 'reverse-lunge', row: 'dumbbell-row', curl: 'bicep-curl', situp: 'sit-up', triceps: 'triceps-extension', raise: 'side-raise', jack: 'jumping-jack',
  legPress: 'leg-press', legCurl: 'leg-curl', legExtension: 'leg-extension', chestPress: 'chest-press', pulldown: 'lat-pulldown', cableRow: 'cable-row', deadlift: 'romanian-deadlift', bench: 'dumbbell-bench-press', bridge: 'glute-bridge', plank: 'plank',
  calf: 'calf-raise', pullup: 'pull-up', dip: 'dip', pushdown: 'triceps-pushdown', rearFly: 'rear-fly', frontRaise: 'front-raise', fly: 'chest-fly', twist: 'russian-twist', climber: 'mountain-climber',
  deadBug: 'dead-bug', snowAngel: 'reverse-snow-angel', kneeLift: 'seated-knee-lift', pullApart: 'band-pull-apart', deskPushup: 'desk-push-up',
};
export const fromCamera = (kind: string): string | null => FROM_CAMERA[kind] ?? null;

const BY_ID = new Map([...EXERCISES, ...SEEN].map((e) => [e.id, e]));
export function exercise(id: string): Exercise {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown exercise: ${id}`);
  return found;
}
