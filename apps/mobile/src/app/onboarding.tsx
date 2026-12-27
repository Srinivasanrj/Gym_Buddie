import { useRouter } from 'expo-router';
import { Onboarding } from '../features/Onboarding';
import { useApp } from '../state';

// Only opened when the user asks for a plan. Saving creates the profile, and the root layout then opens Home.
export default function OnboardingRoute() {
  const { reload } = useApp(), router = useRouter();
  return <Onboarding onSaved={reload} onCancel={() => router.replace('/camera')} />;
}
