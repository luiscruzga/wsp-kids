/** Shared pieces for the character games: question card with read-aloud, gentle feedback, run hook. */
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Volume2 } from 'lucide-react-native';
import { useEffect, useReducer } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { QuizItem } from '../logic/pool';
import { runInit, runReducer, runStars, type RunRules, type RunState } from '../logic/run';
import type { GameOutcome } from '../logic/pool';
import type { Pace } from '../pace';
import { addCoins } from '../store';
import { Critter, type CastId, type Mood } from '../ui/Critters';
import { canSpeak, speak } from '../ui/speak';
import { CoinCounter, StreakFlame } from '../ui/effects';
import { Pill, ProgressBar, QuestionCard } from '../ui/kit';

const CHEERS = ['¡Bien!', '¡Genial!', '¡Eso!', '¡Crack!', '¡Súper!', '¡Bacán!', '¡Toma!', '¡Wena!'];
export const cheer = (i: number) => CHEERS[i % CHEERS.length]!;

export function optionLabel(item: QuizItem, i: number): string {
  return item.kind === 'tf' ? (i === 0 ? '👍 Verdadero' : '👎 Falso') : item.options[i]!;
}

/** Button that reads a text aloud (only where speech is available: web). */
export function SpeakButton({ text, lang = 'es-CL', size = 36 }: { text: string; lang?: 'es-CL' | 'en-US'; size?: number }) {
  const { theme } = useTheme();
  if (!canSpeak) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Escuchar"
      onPress={() => speak(text, lang)}
      hitSlop={8}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sky, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <Volume2 size={size * 0.5} color={palette.ink} />
    </Pressable>
  );
}

/** The question, always visible (never hidden while the kid reads), with read-aloud on web. */
export function AskCard({ item, color, compact, children }: { item: QuizItem; color?: string; compact?: boolean; children?: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View key={item.id + item.prompt} entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)}>
      <QuestionCard color={color} style={compact ? { padding: 12 } : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, gap: 4 }}>
            {item.kind === 'tf' && (
              <Text variant="tiny" muted={!color} color={color ? palette.ink : undefined}>
                ¿VERDADERO O FALSO?
              </Text>
            )}
            <Text variant={compact ? 'h3' : 'h2'} color={color ? palette.ink : undefined}>
              {item.prompt}
            </Text>
          </View>
          <SpeakButton text={item.kind === 'tf' ? `Verdadero o falso: ${item.prompt}` : `${item.prompt}. ${item.options.join('. ')}`} />
        </View>
        {children}
      </QuestionCard>
    </Animated.View>
  );
}

/** Gentle wrong-answer card: shows the right answer and waits for the kid (no clock). */
export function OopsCard({ item, onNext, last, who = 'lupa' }: { item: QuizItem; onNext: () => void; last?: boolean; who?: CastId }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.notice }} accessibilityLiveRegion="polite">
        <Critter id={who} mood="think" size={54} react={item.id} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyBold" color={palette.ink}>
            ¡Casi! La respuesta es:
          </Text>
          <Text variant="bodyBold" color={palette.ink}>
            {optionLabel(item, item.answer)}
          </Text>
          {!!item.explanation && (
            <Text variant="small" color={palette.ink}>
              {item.explanation}
            </Text>
          )}
        </View>
      </View>
      <Button label={last ? 'Ver resultado' : 'Seguir'} iconRight={ArrowRight} onPress={onNext} />
    </Animated.View>
  );
}

/** Big cheerful line after a right answer. */
export function YayBanner({ text, sub }: { text: string; sub?: string | null }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(10).stiffness(220).mass(1)} style={{ alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 8, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.mint, boxShadow: `3px 3px 0px ${theme.colors.shadow}`, alignItems: 'center' }} accessibilityLiveRegion="polite">
      <Text variant="h2" color={palette.ink}>
        {text}
      </Text>
      {!!sub && (
        <Text variant="small" color={palette.ink}>
          {sub}
        </Text>
      )}
    </Animated.View>
  );
}

/** Run state + auto-advance after a right answer (pace.advanceMs). Wrong answers wait for "Seguir". */
export function useRun(items: QuizItem[], pace: Pace, paused: boolean, rules: RunRules = {}) {
  const [s, dispatch] = useReducer((st: RunState, a: Parameters<typeof runReducer>[1]) => runReducer(st, a, rules), items, runInit);
  useEffect(() => {
    if (s.phase !== 'right' || paused) return;
    const t = setTimeout(() => dispatch({ type: 'next' }), pace.advanceMs);
    return () => clearTimeout(t);
  }, [s.phase, s.index, paused, pace.advanceMs]);
  const item = s.items[s.index];
  const mood: Mood = s.phase === 'right' ? (s.streak >= 3 ? 'party' : 'happy') : s.phase === 'wrong' || s.phase === 'retry' ? 'oops' : 'idle';
  return { s, dispatch, item, mood, last: s.index + 1 >= s.items.length };
}

export function runOutcome(s: RunState, extra: Partial<GameOutcome> = {}): GameOutcome {
  return { score: s.score, correct: s.correct, total: Math.max(1, s.items.length), missedIds: s.missed, questionIds: s.items.map((q) => q.id), stars: runStars(s), coins: s.coins || undefined, ...extra };
}

/** Adds earned coins to the hero wallet (same coins as Aventura's shop). */
export function useCoinBank() {
  const qc = useQueryClient();
  return (n: number) => {
    if (n > 0) addCoins(n).then((w) => qc.setQueryData(['learn', 'wallet'], w)).catch(() => {});
  };
}

/** Top row of every character game: progress, streak flame and the coin counter (top-right = coin target). */
export function GameHud({ index, total, streak, coins, children }: { index: number; total: number; streak: number; coins: number; children?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
      <Pill>
        <Text variant="small">
          {Math.min(index + 1, total)}/{total}
        </Text>
      </Pill>
      <ProgressBar value={index / Math.max(1, total)} style={{ flex: 1 }} />
      {children}
      <StreakFlame streak={streak} />
      <CoinCounter value={coins} />
    </View>
  );
}
