/**
 * "Te eliminaron": when the kid is out of a game against bots, offer to end it now with a
 * random bot as the winner instead of watching the bots play to the end.
 */
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';

export function QuickFinish({ onFinish, reducedMotion }: { onFinish: () => void; reducedMotion: boolean }) {
  const [small, setSmall] = useState(false);
  if (small) {
    return (
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 20 }}>
        <Button label="🏁 Terminar ya" size="sm" variant="sunshine" onPress={onFinish} />
      </View>
    );
  }
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 8, alignItems: 'center', zIndex: 20, paddingHorizontal: 10 }}>
      <Animated.View
        entering={reducedMotion ? undefined : FadeInDown.springify().damping(14).stiffness(220).mass(1)}
        style={{
          width: '100%',
          maxWidth: 440,
          gap: 8,
          padding: 12,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderColor: palette.ink,
          backgroundColor: palette.sunshine,
          boxShadow: `4px 4px 0px ${palette.ink}`,
        }}
      >
        <Text variant="bodyBold" color={palette.ink}>
          ¡Uy, te eliminaron! 😅
        </Text>
        <Text variant="small" color={palette.ink}>
          ¿Terminamos ya? Elegimos al ganador al azar entre los bots 🎲
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <Button label="Seguir mirando" size="sm" variant="secondary" onPress={() => setSmall(true)} />
          <Button label="🏁 Terminar ya" size="sm" onPress={onFinish} />
        </View>
      </Animated.View>
    </View>
  );
}

/** Random winner among the bots still in the game; the rest keep their order. */
export function pickBotWinner(order: number[], botsStillIn: number[]): { winner: number; ranking: number[] } {
  const pool = botsStillIn.length ? botsStillIn : order;
  const winner = pool[Math.floor(Math.random() * pool.length)] ?? order[0] ?? 0;
  return { winner, ranking: [winner, ...order.filter((i) => i !== winner)] };
}
