import { useRouter } from 'expo-router';
import { Button } from '../ui/components';

// Goes back, or to Profile when the page was opened directly.
export function Back() {
  const router = useRouter();
  return <Button title="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />;
}
