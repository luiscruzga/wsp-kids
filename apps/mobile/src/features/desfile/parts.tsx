/** Desfile de skins: the 3D stage, the star vote with its burst, and the podium. */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Avatar, Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { Avatar3D } from '@/features/avatar3d/Avatar3D';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import type { Emote } from '@/features/avatar3d/types';
import type { AvatarConfig, ParadeEntry, ParadePodium } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const EMOTES: Emote[] = ['saludar', 'bailar', 'saltar'];

/** Spinning light rays behind the model. */
function Spotlight({ size, color, reduced }: { size: number; color: string; reduced: boolean }) {
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!reduced) rot.value = withRepeat(withTiming(360, { duration: 22_000, easing: Easing.linear }), -1, false);
  }, [reduced, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const rays = 12;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size * 2, height: size * 2, left: -size / 2, top: -size / 2 }, style]}>
      {Array.from({ length: rays }, (_, i) => (
        <View
          key={i}
          style={{ position: 'absolute', left: size - size * 0.09, top: 0, width: size * 0.18, height: size, backgroundColor: color, opacity: i % 2 ? 0.28 : 0.12, transformOrigin: 'bottom', transform: [{ rotate: `${(360 / rays) * i}deg` }] }}
        />
      ))}
    </Animated.View>
  );
}

/**
 * The runway: ONE 3D avatar (a WebGL context is expensive) that swaps its look when `config`/`skinUrl` change.
 * Drag to turn it around; it waves and dances on its own.
 */
export function Runway({ config, skinUrl, label, size, color = palette.bubblegum, reduced, lookKey }: { config: AvatarConfig | null | undefined; skinUrl?: string | null; label: string; size: number; color?: string; reduced: boolean; lookKey: string }) {
  const { theme } = useTheme();
  const cfg = useMemo(() => normalizeConfig(config), [config]);
  const skin = useSkinImg(cfg.skinId ? skinUrl : null);
  const texture = useAvatarTexture(cfg, cfg.skinId ? skin.data : null);
  const [emote, setEmote] = useState<{ name: Emote; nonce: number } | null>(null);
  const pop = useSharedValue(1);

  useEffect(() => {
    // a new model walks in: little pop + hello
    if (!reduced) pop.set(withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, { damping: 7, stiffness: 240, mass: 1 })));
    let n = 0;
    const first = setTimeout(() => setEmote({ name: 'saludar', nonce: Date.now() }), 350);
    const loop = reduced
      ? null
      : setInterval(() => {
          n += 1;
          setEmote({ name: EMOTES[n % EMOTES.length]!, nonce: Date.now() });
        }, 4200);
    return () => {
      clearTimeout(first);
      if (loop) clearInterval(loop);
    };
  }, [lookKey, reduced, pop]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <View style={{ width: size, height: size, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: color, overflow: 'hidden', boxShadow: `5px 5px 0px ${theme.colors.shadow}` }}>
      <Spotlight size={size} color={palette.cream} reduced={reduced} />
      {/* the catwalk */}
      <View style={{ position: 'absolute', left: '18%', right: '18%', bottom: 0, height: '16%', backgroundColor: palette.ink, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, opacity: 0.85 }} />
      <View style={{ position: 'absolute', left: '26%', right: '26%', bottom: '11%', height: 4, borderRadius: 2, backgroundColor: palette.sunshine }} />
      <Animated.View style={[{ flex: 1 }, popStyle]}>
        <Avatar3D config={cfg} texture={texture} emote={emote} style={{ flex: 1 }} accessibilityLabel={label} />
      </Animated.View>
    </View>
  );
}

/* ───────────── star vote ───────────── */

function Spark({ i, nonce, color }: { i: number; nonce: number; color: string }) {
  const t = useSharedValue(1);
  useEffect(() => {
    if (!nonce) return;
    t.value = 0;
    t.value = withTiming(1, { duration: 620 + (i % 3) * 90, easing: Easing.out(Easing.cubic) });
  }, [nonce, i, t]);
  const angle = (i / 10) * Math.PI * 2 + (i % 2 ? 0.25 : 0);
  const dist = 54 + (i % 4) * 14;
  const style = useAnimatedStyle(() => ({
    opacity: t.value >= 1 ? 0 : 1 - t.value * t.value,
    transform: [{ translateX: Math.cos(angle) * dist * t.value }, { translateY: Math.sin(angle) * dist * t.value - 18 * t.value }, { rotate: `${t.value * 220}deg` }, { scale: 1.3 - t.value * 0.7 }],
  }));
  return (
    <Animated.Text pointerEvents="none" style={[{ position: 'absolute', fontSize: 16, lineHeight: 20, color }, style]}>
      ★
    </Animated.Text>
  );
}

function Star({ on, index, nonce, size, onPress, disabled }: { on: boolean; index: number; nonce: number; size: number; onPress: () => void; disabled?: boolean }) {
  const { theme } = useTheme();
  const s = useSharedValue(1);
  const r = useSharedValue(0);
  useEffect(() => {
    if (!nonce || !on) return;
    s.value = withDelay(index * 55, withSequence(withTiming(1.55, { duration: 110 }), withSpring(1, { damping: 5, stiffness: 260, mass: 1 })));
    r.value = withDelay(index * 55, withSequence(withTiming(-18, { duration: 90 }), withSpring(0, { damping: 5, stiffness: 220, mass: 1 })));
  }, [nonce, on, index, s, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { rotate: `${r.value}deg` }] }));
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${index + 1} ${index === 0 ? 'estrella' : 'estrellas'}`} accessibilityState={{ selected: on }}>
      <Animated.View style={[{ width: size, height: size, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: on ? palette.sunshine : theme.colors.surface, alignItems: 'center', justifyContent: 'center', boxShadow: `2px 2px 0px ${theme.colors.shadow}` }, style]}>
        <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.62 }} color={on ? palette.ink : theme.colors.textMuted}>
          ★
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** Five big stars. Tapping one makes them pop in a wave with a star burst (sound + haptics). */
export function StarVote({ value, onVote, disabled, reduced }: { value: number | null; onVote: (stars: number) => void; disabled?: boolean; reduced: boolean }) {
  const [nonce, setNonce] = useState(0);
  const [local, setLocal] = useState<number | null>(value);
  useEffect(() => setLocal(value), [value]);
  const size = 46;
  const pick = (n: number) => {
    setLocal(n);
    if (!reduced) setNonce(Date.now());
    fx.play(n >= 4 ? 'levelup' : 'match', { pitch: 0.9 + n * 0.06 });
    fx.haptic(n >= 4 ? 'success' : 'medium');
    onVote(n);
  };
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} index={n - 1} on={(local ?? 0) >= n} nonce={nonce} size={size} disabled={disabled} onPress={() => pick(n)} />
        ))}
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, alignItems: 'center', justifyContent: 'center' }}>
        {Array.from({ length: 10 }, (_, i) => (
          <Spark key={i} i={i} nonce={nonce} color={[palette.sunshine, palette.tangerine, palette.bubblegum, palette.mint][i % 4]!} />
        ))}
      </View>
    </View>
  );
}

/** "⭐ 4,5 · 3 votos" (hidden scores show a hint instead). */
export function scoreText(e: Pick<ParadeEntry, 'votes' | 'starsTotal'>): string {
  if (e.votes === null || e.starsTotal === null) return 'Vota para ver su puntaje';
  if (!e.votes) return 'Aún sin votos';
  return `⭐ ${formatNumber(e.starsTotal / e.votes, 1)} · ${formatNumber(e.votes)} ${e.votes === 1 ? 'voto' : 'votos'}`;
}

/* ───────────── podium ───────────── */

const STEP = [
  { h: 92, color: palette.sunshine, medal: '🥇' },
  { h: 66, color: palette.sky, medal: '🥈' },
  { h: 48, color: palette.tangerine, medal: '🥉' },
];

export function Podium({ data, reduced, onPick }: { data: ParadePodium; reduced: boolean; onPick?: (e: ParadeEntry) => void }) {
  const { theme } = useTheme();
  // 2nd · 1st · 3rd, like a real podium
  const order = [data.podium[1], data.podium[0], data.podium[2]].filter((p): p is ParadePodium['podium'][number] => !!p);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10 }}>
      {order.map((p) => {
        const step = STEP[p.rank - 1]!;
        return (
          <Animated.View key={p.entry.id} entering={reduced ? undefined : FadeInDown.delay((3 - p.rank) * 220).springify().damping(11).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 6, flex: 1, maxWidth: 130 }}>
            <Pressable onPress={onPick ? () => onPick(p.entry) : undefined} accessibilityRole="button" accessibilityLabel={`Puesto ${p.rank}: ${p.entry.user?.displayName ?? 'Peque'}`} style={{ alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: p.rank === 1 ? 30 : 24, lineHeight: p.rank === 1 ? 36 : 30 }}>{step.medal}</Text>
              <Avatar uri={p.entry.user?.avatarUrl} name={p.entry.user?.displayName} size={p.rank === 1 ? 64 : 52} ring={p.entry.mine ? palette.tangerine : undefined} />
              <Text variant="bodyBold" numberOfLines={1}>
                {p.entry.mine ? 'Tú' : (p.entry.user?.displayName ?? 'Peque')}
              </Text>
            </Pressable>
            <View style={{ alignSelf: 'stretch', height: step.h, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: step.color, alignItems: 'center', justifyContent: 'center', boxShadow: `3px 3px 0px ${theme.colors.shadow}` }}>
              <Text variant="h3" color={palette.ink}>
                {p.rank}°
              </Text>
              <Text variant="tiny" color={palette.ink}>
                ⭐ {formatNumber(p.entry.starsTotal ?? 0)}
              </Text>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}
