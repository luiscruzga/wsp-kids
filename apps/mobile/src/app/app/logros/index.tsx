/** Logros: Mi nivel · Desafíos · Muro · Ranking (kids). */
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Medal, Target, Trophy, Users } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { EmptyState, Screen, Segmented } from '@/components/ui';
import { ChallengesTab } from '@/features/progress/screens/ChallengesTab';
import { MyLevelTab } from '@/features/progress/screens/MyLevelTab';
import { RankingTab } from '@/features/progress/screens/RankingTab';
import { WallTab } from '@/features/progress/screens/WallTab';
import { flushPlays, progressKeys, useLevel } from '@/features/progress/track';

type Tab = 'nivel' | 'desafios' | 'muro' | 'ranking';
const TABS: { value: Tab; label: string; icon: typeof Trophy }[] = [
  { value: 'nivel', label: 'Mi nivel', icon: Trophy },
  { value: 'desafios', label: 'Desafíos', icon: Target },
  { value: 'muro', label: 'Muro', icon: Users },
  { value: 'ranking', label: 'Ranking', icon: Medal },
];

export default function LogrosScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const initial = TABS.some((t) => t.value === params.tab) ? (params.tab as Tab) : 'nivel';
  const [tab, setTab] = useState<Tab>(initial);
  const lvl = useLevel();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const onChange = (t: Tab) => {
    setTab(t);
    router.setParams({ tab: t });
  };

  return (
    <Screen
      title="Logros"
      subtitle={lvl.level ? `Nivel ${lvl.level} · ${lvl.summary?.league.emoji ?? ''} ${lvl.summary?.league.name ?? ''}` : 'Sube de nivel jugando y aprendiendo'}
      maxWidth={900}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await flushPlays().catch(() => null);
        await qc.invalidateQueries({ queryKey: progressKeys.all });
        setRefreshing(false);
      }}
    >
      {!lvl.isKid ? (
        <EmptyState emoji="🏆" title="Esto es para los peques" message="Los niveles y desafíos de tus hijos se ven en su ficha del panel familiar." />
      ) : (
        <View style={{ gap: 16, paddingBottom: 24 }}>
          <Segmented options={TABS} value={tab} onChange={onChange} />
          {tab === 'nivel' && <MyLevelTab />}
          {tab === 'desafios' && <ChallengesTab />}
          {tab === 'muro' && <WallTab />}
          {tab === 'ranking' && <RankingTab />}
        </View>
      )}
    </Screen>
  );
}
