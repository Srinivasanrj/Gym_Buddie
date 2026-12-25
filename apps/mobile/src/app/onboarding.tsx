import { Onboarding } from '../features/Onboarding';
import { useApp } from '../state';

// Saving creates the profile, and the root layout then opens Home.
export default function OnboardingRoute() {
  const { reload } = useApp();
  return <Onboarding onSaved={reload} />;
}
