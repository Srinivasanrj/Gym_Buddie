import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { hasClips } from '../../platform/clips';
import { today, useUser } from '../../state';
import { Icon } from '../../ui/art';
import { Button, Card, Screen, T } from '../../ui/components';
import { useColors } from '../../ui/theme';

const LINKS: { title: string; url: Href }[] = [
  { title: 'Progress and records', url: '/profile/progress' },
  { title: 'Workout history', url: '/profile/history' },
  ...(hasClips ? [{ title: 'Reels', url: '/profile/reels' as const }] : []),
  { title: 'Food and sleep answers', url: '/profile/answers' },
  { title: 'Weekly routine', url: '/profile/routine' },
  { title: 'Progress photos', url: '/profile/photos' },
  { title: 'Measurements', url: '/profile/measure' },
  { title: 'Settings and privacy', url: '/profile/settings' },
];

export default function Profile() {
  const { repo, user, reload } = useUser(), router = useRouter(), c = useColors();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState(false);
  return (
    <Screen inTabs sheet={asking && (
      <>
        <T size="title">Has a doctor cleared you to exercise?</T>
        <T>Only continue if a doctor knows about your answers and said you can exercise. Your plan will then include strength work.</T>
        {problem && <T live bold>That was not saved. Try again.</T>}
        <Button big kind="primary" title="Yes, continue" onPress={async () => { try { await repo.doctorCleared(today()); await reload(); setAsking(false); } catch (e) { console.error(e); setProblem(true); } }} />
        <Button kind="text" title="Not yet" onPress={() => setAsking(false)} />
      </>
    )}>
      <T size="title">{user.name}</T>
      {user.screening === 'see_doctor' && (
        <Card tone="pink">
          <T size="heading">Please speak with a doctor first</T>
          <T>Your health answers mean strength training needs a doctor’s approval. Until then, your plan has only easy mobility.</T>
          <Button kind="dark" title="A doctor has cleared me" onPress={() => setAsking(true)} />
        </Card>
      )}
      <View style={{ gap: 8 }}>
        {LINKS.map((l) => (
          <Pressable key={l.title} accessibilityRole="button" onPress={() => router.push(l.url)}
            style={({ pressed }) => ({ minHeight: 64, borderRadius: 22, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: c.card, opacity: pressed ? 0.7 : 1 })}>
            <T size="heading">{l.title}</T>
            <Icon name="next" color={c.dim} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
