/** "Cofre sorpresa": shake, pop and reveal a cosmetic or bonus XP. Free, cosmetic only, never sold. */
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { AppModal, Button, Text, useToast } from '@/components/ui';
import { Confetti } from '@/features/arcade/ui/Confetti';
import { fx } from '@/features/arcade/fx';
import { errorMessage } from '@/lib/api';
import type { ChestOpenResult } from '@/lib/api-types';
import { palette } from '@/theme/tokens';
import { useOpenChest } from './api';
import { emitXp } from './track';
import { RewardChip } from './ui';

export function ChestModal({ chestIds, visible, onClose }: { chestIds: string[]; visible: boolean; onClose: () => void }) {
  const reduced = useReducedMotion();
  const toast = useToast();
  const open = useOpenChest();
  const [result, setResult] = useState<ChestOpenResult | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const shake = useSharedValue(0);
  const remaining = chestIds.filter((id) => !opened.includes(id));
  const current = remaining[0];

  useEffect(() => {
    if (!visible || reduced || result) return;
    shake.set(withRepeat(withSequence(withTiming(-8, { duration: 90 }), withTiming(8, { duration: 90 }), withTiming(0, { duration: 90 }), withTiming(0, { duration: 700 })), -1, false));
  }, [visible, reduced, result, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${shake.value}deg` }] }));

  const doOpen = async () => {
    if (!current) return;
    shake.set(reduced ? 0 : withSequence(withTiming(-16, { duration: 60 }), withTiming(16, { duration: 60 }), withTiming(-16, { duration: 60 }), withSpring(0)));
    const r = await open.mutateAsync(current).catch((e: unknown) => {
      toast.error('No se pudo abrir', errorMessage(e));
      return null;
    });
    if (!r) return;
    setOpened((o) => [...o, current]);
    setResult(r);
    fx.play(r.reward.ref ? 'levelup' : 'coin');
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    emitXp(r.xp);
  };

  const close = () => {
    setResult(null);
    setOpened([]);
    onClose();
  };

  return (
    <AppModal visible={visible} onClose={close} title="Cofre sorpresa" subtitle="¡Premios gratis por jugar y cumplir desafíos!" variant="dialog" maxWidth={420}>
      <View style={{ alignItems: 'center', gap: 14, paddingVertical: 8, minHeight: 260 }}>
        {result ? (
          <>
            {!reduced && <Confetti count={36} seed={opened.length * 13} />}
            <Animated.View entering={reduced ? undefined : ZoomIn.springify()} style={{ alignItems: 'center', gap: 10 }}>
              {result.reward.def ? (
                <>
                  <Text variant="h2" center>
                    ¡Nuevo premio!
                  </Text>
                  <RewardChip reward={result.reward.def} />
                  <Text variant="small" muted center>
                    Lo puedes usar en "Mi nivel" 👑
                  </Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 64 }}>⚡</Text>
                  <Text variant="h2" center>
                    +{result.reward.xp} XP
                  </Text>
                </>
              )}
            </Animated.View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {remaining.length > 0 ? <Button label={`Abrir otro (${remaining.length})`} variant="sunshine" onPress={() => setResult(null)} /> : null}
              <Button label="¡Listo!" variant={remaining.length ? 'secondary' : 'primary'} onPress={close} />
            </View>
          </>
        ) : current ? (
          <>
            <Animated.View style={[{ width: 150, height: 150, borderRadius: 32, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.sunshine, alignItems: 'center', justifyContent: 'center', boxShadow: `6px 6px 0px ${palette.ink}` }, shakeStyle]}>
              <Text style={{ fontSize: 84 }}>🎁</Text>
            </Animated.View>
            <Text variant="bodyBold" center>
              {remaining.length > 1 ? `Tienes ${remaining.length} cofres` : '¡Tienes un cofre!'}
            </Text>
            <Button label="¡Abrir!" size="lg" loading={open.isPending} onPress={doOpen} />
          </>
        ) : (
          <Text muted center>
            No tienes cofres por abrir. ¡Completa desafíos para ganar más! 🎯
          </Text>
        )}
      </View>
    </AppModal>
  );
}
