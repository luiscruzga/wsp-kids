import { router, useLocalSearchParams } from 'expo-router';

import { Button, EmptyState, Screen } from '@/components/ui';
import { gameById } from '@/features/arcade/registry';
import { GamePlayer } from '@/features/arcade/ui/GamePlayer';

export default function ArcadeGameScreen() {
  const params = useLocalSearchParams<{ game: string; continue?: string }>();
  const def = gameById(params.game);
  if (!def) {
    return (
      <Screen back="/app/arcade">
        <EmptyState emoji="🕹️" title="Ese juego no existe" message="Vuelve al Arcade y elige otro." action={<Button label="Ir al Arcade" onPress={() => router.replace('/app/arcade' as never)} />} />
      </Screen>
    );
  }
  return <GamePlayer key={def.id} def={def} continueSaved={params.continue === '1'} />;
}
