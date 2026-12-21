import { router, useLocalSearchParams } from 'expo-router';

import { Button, EmptyState, Screen } from '@/components/ui';
import { gameById } from '@/features/arcade/registry';
import { GamePlayer } from '@/features/arcade/ui/GamePlayer';
import { useActivity } from '@/features/presence/activity';
import { HomeworkGate } from '@/features/school/HomeworkGate';

export default function ArcadeGameScreen() {
  const params = useLocalSearchParams<{ game: string; continue?: string }>();
  const def = gameById(params.game);
  useActivity(def ? { kind: 'playing', label: def.title } : null);
  if (!def) {
    return (
      <Screen back="/app/arcade">
        <EmptyState emoji="🕹️" title="Ese juego no existe" message="Vuelve al Arcade y elige otro." action={<Button label="Ir al Arcade" onPress={() => router.replace('/app/arcade' as never)} />} />
      </Screen>
    );
  }
  return (
    <HomeworkGate key={def.id} game={def.title}>
      <GamePlayer key={def.id} def={def} continueSaved={params.continue === '1'} />
    </HomeworkGate>
  );
}
