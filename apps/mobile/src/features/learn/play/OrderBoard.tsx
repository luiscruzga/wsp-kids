import { RotateCcw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { scramble } from '../logic/pool';
import { Rng } from '../rng';
import { learnFx } from '../ui/fx';
import { Feedback, useShake } from '../ui/kit';

/**
 * Tap-to-place ordering board (works the same with touch, mouse and screen readers).
 * Reports once: `onDone(firstTry)` after the right order, or `onDone(false)` after revealing it.
 */
export function OrderBoard({ items, seed, letters, onDone, explanation, advanceMs = 900 }: { items: string[]; seed: number; letters?: boolean; explanation?: string | null; onDone: (firstTry: boolean) => void; advanceMs?: number }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const shuffled = useMemo(() => scramble(items.map((text, id) => ({ id, text })), new Rng(seed), (a, b) => a.text === b.text), [items, seed]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [tries, setTries] = useState(0);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'right' | 'reveal'>('playing');
  const [flash, setFlash] = useState(0);
  const shake = useShake(flash);

  const place = (id: number) => {
    if (status !== 'playing' && status !== 'wrong') return;
    learnFx.tap();
    const next = [...placed, id];
    setPlaced(next);
    setStatus('playing');
    if (next.length === items.length) {
      const ok = next.every((pid, i) => shuffled.find((x) => x.id === pid)!.text === items[i]);
      if (ok) {
        learnFx.good();
        setStatus('right');
        setTimeout(() => onDone(tries === 0), advanceMs);
      } else {
        learnFx.bad();
        setFlash((f) => f + 1);
        if (tries >= 1) setStatus('reveal');
        else {
          setTries(1);
          setStatus('wrong');
        }
      }
    }
  };
  const unplace = (id: number) => {
    if (status === 'right' || status === 'reveal') return;
    setPlaced(placed.filter((x) => x !== id));
    setStatus('playing');
  };
  const keepRight = () => {
    // keep the correct prefix, return the rest
    const keep: number[] = [];
    let i = 0;
    while (i < placed.length && shuffled.find((x) => x.id === placed[i])!.text === items[i]) {
      keep.push(placed[i]!);
      i += 1;
    }
    setPlaced(keep);
    setStatus('playing');
  };

  const textOf = (id: number) => shuffled.find((x) => x.id === id)!.text;
  const slotColor = (i: number) => {
    if (status === 'right') return palette.mint;
    if (status === 'wrong' || status === 'reveal') return textOf(placed[i]!) === items[i] ? palette.mint : palette.danger;
    return candy[i % candy.length];
  };

  const chip = (label: string, bg: string, onPress: (() => void) | undefined, n?: number, dim?: boolean) => (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={n ? `${n}: ${label}` : label} style={({ pressed }) => ({ transform: [{ translateY: pressed ? 2 : 0 }], opacity: dim ? 0.35 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: letters ? 52 : 46, minWidth: letters ? 46 : undefined, paddingHorizontal: letters ? 10 : 14, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: bg, justifyContent: 'center', boxShadow: dim ? undefined : `3px 3px 0px ${theme.colors.shadow}` }}>
        {n !== undefined && !letters && (
          <Text variant="tiny" color={palette.ink}>
            {n}.
          </Text>
        )}
        <Text variant={letters ? 'h2' : 'bodyBold'} color={bg === theme.colors.surface ? theme.colors.text : palette.ink} style={letters ? undefined : { flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );

  const shown = status === 'reveal' ? items : placed.map(textOf);

  return (
    <View style={{ gap: 14 }}>
      <Animated.View style={[{ gap: 8, minHeight: letters ? 60 : 60, padding: 10, borderRadius: radius.lg, borderWidth: 2, borderStyle: 'dashed', borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, flexDirection: letters ? 'row' : 'column', flexWrap: 'wrap', justifyContent: letters ? 'center' : 'flex-start' }, shake]}>
        {!shown.length && (
          <Text muted center style={{ alignSelf: 'center' }}>
            Toca en orden 👇
          </Text>
        )}
        {shown.map((t, i) => (
          <Animated.View key={`${t}-${i}`} layout={reduced ? undefined : LinearTransition.springify().damping(18).stiffness(220).mass(1)}>
            {chip(t, status === 'reveal' ? palette.mint : slotColor(i), status === 'reveal' ? undefined : () => unplace(placed[i]!), i + 1)}
          </Animated.View>
        ))}
      </Animated.View>
      <View style={{ gap: 8, flexDirection: letters ? 'row' : 'column', flexWrap: 'wrap', justifyContent: 'center' }}>
        {shuffled.map((x) => {
          const used = placed.includes(x.id);
          return <View key={x.id}>{chip(x.text, theme.colors.surface, used || status === 'right' || status === 'reveal' ? undefined : () => place(x.id), undefined, used)}</View>;
        })}
      </View>
      {status === 'wrong' && (
        <View style={{ gap: 10 }}>
          <Feedback ok={false} text="Casi… los rojos no van ahí" />
          <Button label="Intentar de nuevo" icon={RotateCcw} variant="secondary" onPress={keepRight} />
        </View>
      )}
      {status === 'right' && <Feedback ok text="¡Perfecto! 🎉" sub={explanation && !letters ? explanation : null} />}
      {status === 'reveal' && (
        <View style={{ gap: 10 }}>
          <Feedback ok={false} text="Así era el orden correcto" sub={explanation && !letters ? explanation : null} />
          <Button label="Seguir" onPress={() => onDone(false)} />
        </View>
      )}
    </View>
  );
}
