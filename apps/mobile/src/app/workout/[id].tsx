import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Player } from '../../features/Player';
import type { Session } from '../../db/types';
import { useUser } from '../../state';
import { Button, Screen, T } from '../../ui/components';

export default function WorkoutRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo } = useUser(), router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined); // null: not found
  const refresh = useCallback(async () => {
    const s = await repo.getSession(id);
    setSession(s);
    return s;
  }, [repo, id]);
  useEffect(() => { repo.getSession(id).then(setSession, (e) => { console.error(e); setSession(null); }); }, [repo, id]);
  const ended = !!session && session.endedAt !== null;
  useEffect(() => { if (ended) router.replace(`/summary/${id}`); }, [ended, id, router]);

  if (session === null) return <Screen footer={<Button title="Go to Home" onPress={() => router.dismissTo('/')} />}><T size="title">This workout was not found.</T></Screen>;
  return session && !ended ? <Player session={session} refresh={refresh} /> : <Screen>{null}</Screen>;
}
