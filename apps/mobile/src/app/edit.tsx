import { useRouter } from 'expo-router';
import { Onboarding } from '../features/Onboarding';
import { useUser } from '../state';

export default function EditRoute() {
  const { user, reload } = useUser(), router = useRouter();
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  return <Onboarding initial={user} onCancel={leave} onSaved={async () => { await reload(); leave(); }} />;
}
