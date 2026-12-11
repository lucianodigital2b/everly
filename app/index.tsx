import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { authStore } from '../zustand/auth-store';
import { colors } from '../constants/colors';
import { hasSeenIntro } from '../utils/introSeen';

export default function Index() {
  const [hydrated, setHydrated] = useState(
    () => authStore.persist.hasHydrated()
  );
  const token = authStore((s) => s.data?.token);
  // null while the flag loads; signed-in users never need it.
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);

  useEffect(() => {
    hasSeenIntro().then(setIntroSeen);
  }, []);

  useEffect(() => {
    if (hydrated) return;
    const unsub = authStore.persist.onFinishHydration(() => setHydrated(true));
    return unsub;
  }, [hydrated]);

  if (!hydrated || (!token && introSeen === null)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.backgroundPrimary, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (token) return <Redirect href="/(tabs)" />;
  return <Redirect href={introSeen ? '/(auth)/welcome' : '/(auth)/intro'} />;
}
