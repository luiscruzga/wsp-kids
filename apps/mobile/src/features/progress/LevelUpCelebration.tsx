/**
 * Full-screen level-up party: spinning sunburst, the new level badge popping in, the kid's 3D avatar
 * dancing (2D avatar bouncing as fallback), the rewards of the road, confetti, haptics and a fanfare.
 * Reduced motion: no spinning/bouncing/confetti, just the content.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, useToast } from '@/components/ui';
import { Avatar3D } from '@/features/avatar3d/Avatar3D';
import { useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { Confetti } from '@/features/arcade/ui/Confetti';
import { fx } from '@/features/arcade/fx';
import { useMe, useMyAvatar } from '@/hooks/queries';
import { get, errorMessage } from '@/lib/api';
import type { Achievement, Paginated, RewardDef } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';
import { useShareAchievement } from './api';
import { FramedAvatar, LevelBadge, RewardChip } from './ui';
import { useLevel } from './track';

export interface LevelUpInfo {
  from: number;
  to: number;
  rewards: RewardDef[];
}

function Sunburst({ reduced }: { reduced: boolean }) {
  const { width, height } = useWindowDimensions();
  const size = Math.max(width, height) * 1.6;
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!reduced) rot.value = withRepeat(withTiming(360, { duration: 18_000, easing: Easing.linear }), -1, false);
  }, [reduced, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const rays = 16;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, left: (width - size) / 2, top: (height - size) / 2 }, style]}>
      {Array.from({ length: rays }, (_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: size / 2 - size * 0.06,
            top: 0,
            width: size * 0.12,
            height: size / 2,
            backgroundColor: i % 2 ? palette.sunshine : palette.tangerine,
            opacity: 0.22,
            transformOrigin: 'bottom',
            transform: [{ rotate: `${(360 / rays) * i}deg` }],
          }}
        />
      ))}
    </Animated.View>
  );
}

function DancingAvatar({ reduced }: { reduced: boolean }) {
  const me = useMe();
  const mine = useMyAvatar();
  const level = useLevel();
  const cfg = useMemo(() => normalizeConfig(mine.data?.config), [mine.data?.config]);
  const skinImg = useSkinImg(mine.data?.skin?.textureUrl);
  const texture = useAvatarTexture(cfg, cfg.skinId ? skinImg.data : null);
  const [emote, setEmote] = useState<{ name: 'bailar'; nonce: number } | null>(null);
  const bounce = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    bounce.value = withRepeat(withSequence(withTiming(-14, { duration: 260 }), withTiming(0, { duration: 260 })), -1, false);
    const t = setTimeout(() => setEmote({ name: 'bailar', nonce: Date.now() }), 700);
    const loop = setInterval(() => setEmote({ name: 'bailar', nonce: Date.now() }), 3600);
    return () => {
      clearTimeout(t);
      clearInterval(loop);
    };
  }, [reduced, bounce]);
  const bounceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bounce.value }] }));

  if (mine.data?.config) {
    return (
      <View style={{ width: 220, height: 220 }}>
        <Avatar3D config={cfg} texture={texture} emote={emote} interactive={false} style={{ flex: 1 }} accessibilityLabel="Tu avatar bailando" />
      </View>
    );
  }
  return (
    <Animated.View style={[{ paddingVertical: 16 }, bounceStyle]}>
      <FramedAvatar uri={me.data?.avatarUrl} name={me.data?.displayName} frame={level.summary?.frame} size={120} />
    </Animated.View>
  );
}

export function LevelUpCelebration({ info, onClose }: { info: LevelUpInfo | null; onClose: () => void }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const share = useShareAchievement();
  const [burst, setBurst] = useState(0);
  const pop = useSharedValue(0);

  useEffect(() => {
    if (!info) return;
    pop.value = 0;
    pop.value = reduced ? 1 : withDelay(150, withSpring(1, { damping: 7, stiffness: 140, mass: 0.9 }));
    fx.play('levelup');
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const t1 = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}), 350);
      const t2 = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 700);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [info, reduced, pop]);

  useEffect(() => {
    if (!info || reduced) return;
    setBurst(1);
    const t = setInterval(() => setBurst((b) => (b < 4 ? b + 1 : b)), 1400);
    const s = setTimeout(() => fx.play('sparkle'), 900);
    return () => {
      clearInterval(t);
      clearTimeout(s);
    };
  }, [info, reduced]);

  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: 0.2 + pop.value * 0.8 }, { rotate: `${(1 - pop.value) * -40}deg` }], opacity: Math.min(1, pop.value * 1.5) }));

  if (!info) return null;
  const rewards = info.rewards.filter((r, i, a) => a.findIndex((x) => x.ref === r.ref) === i);
  const chests = rewards.filter((r) => r.kind === 'chest').length;
  const items = rewards.filter((r) => r.kind !== 'chest');

  const onShare = async () => {
    try {
      const list = await get<Paginated<Achievement>>('/v1/progress/achievements', { shared: 'false', pageSize: 10 });
      const a = list.items.find((x) => x.kind === 'level_up');
      if (!a) {
        toast.show({ title: 'Ya está en tu muro 🙂', tone: 'info' });
        return;
      }
      await share.mutateAsync(a.id);
      toast.success('¡Compartido en el muro! 🎉', 'Tus amigos lo van a ver');
      onClose();
    } catch (e) {
      toast.error('No se pudo compartir', errorMessage(e));
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.grape, overflow: 'hidden' }]}>
        <Sunburst reduced={reduced} />
        {!reduced && burst > 0 && Array.from({ length: burst }, (_, i) => <Confetti key={i} seed={i * 31 + info.to} count={40} />)}
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, gap: 14 }}>
          <Animated.View entering={reduced ? undefined : FadeIn.duration(300)}>
            <Text variant="hero" center color={palette.cream} style={{ textShadowColor: palette.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
              ¡SUBISTE DE NIVEL!
            </Text>
          </Animated.View>
          <Animated.View style={badgeStyle}>
            <LevelBadge level={info.to} size="lg" />
          </Animated.View>
          <DancingAvatar reduced={reduced} />
          <View style={{ backgroundColor: palette.cream, borderRadius: radius.xl, borderWidth: 3, borderColor: palette.ink, padding: 16, gap: 10, width: '100%', maxWidth: 460, boxShadow: `6px 6px 0px ${palette.ink}` }}>
            <Text variant="h3" center color={palette.ink}>
              {items.length || chests ? '🎁 ¡Ganaste premios!' : '⭐ ¡Sigue así!'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {items.map((r, i) => (
                <Animated.View key={r.ref} entering={reduced ? undefined : FadeInDown.delay(500 + i * 120).springify()}>
                  <RewardChip reward={r} compact />
                </Animated.View>
              ))}
              {chests > 0 && (
                <Animated.View entering={reduced ? undefined : FadeInDown.delay(500 + items.length * 120).springify()}>
                  <RewardChip reward={{ ref: 'chest', kind: 'chest', name: chests > 1 ? `${chests} cofres sorpresa` : 'Cofre sorpresa', emoji: '🎁' }} compact />
                </Animated.View>
              )}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button label="¡Genial!" variant="sunshine" onPress={onClose} />
              <Button label="Compartir en el muro" variant="mint" loading={share.isPending} onPress={onShare} />
              <Button
                label="Ver premios"
                variant="secondary"
                onPress={() => {
                  onClose();
                  router.push('/app/logros' as never);
                }}
              />
            </View>
          </View>
        </ScrollView>
        <Pressable accessibilityLabel="Cerrar" onPress={onClose} style={{ position: 'absolute', top: insets.top + 8, right: 12, padding: 10 }}>
          <Text style={{ fontSize: 22, color: palette.cream }}>✕</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
