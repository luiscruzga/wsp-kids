/** "La cocina de Chef Pompón": each ordering question is a recipe. Add the steps to the pot in the right order. */
import { useEffect, useMemo, useReducer, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { orderPool, scramble, type OrderItem } from '../logic/pool';
import { cookDone, cookInit, cookTap, type CookState } from '../logic/race';
import { Rng } from '../rng';
import { Critter } from '../ui/Critters';
import { CoinCounter, FxStage, Sunburst, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { Pill, ProgressBar, QuestionCard } from '../ui/kit';
import { SpeakButton, useCoinBank, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const INGREDIENTS = ['🥕', '🧅', '🍅', '🧀', '🥚', '🌽', '🥔', '🍄', '🫑', '🥦'];
const DISHES = ['🍲', '🍝', '🥘', '🍕', '🥧', '🍜'];
const RECIPES = 4;

function pickRecipes(pack: GameProps['pack'], seed: number, missed: string[]): OrderItem[] {
  const rng = new Rng(seed);
  const pool = orderPool(pack);
  const miss = new Set(missed);
  const real = rng.shuffle(pool.filter((o) => !o.letters));
  const words = rng.shuffle(pool.filter((o) => o.letters));
  const first = [...real.filter((o) => miss.has(o.id)), ...real.filter((o) => !miss.has(o.id))];
  return [...first, ...words].slice(0, RECIPES);
}

function Pot({ bubbling }: { bubbling: number }) {
  const reduced = useReducedMotion();
  const b = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    b.value = withRepeat(withSequence(withTiming(1, { duration: 500 }), withTiming(0, { duration: 500 })), -1);
  }, [b, reduced]);
  const jig = useWobble(bubbling);
  const steam = useAnimatedStyle(() => ({ opacity: 0.4 + b.value * 0.5, transform: [{ translateY: -b.value * 8 }] }));
  return (
    <Animated.View style={[{ alignItems: 'center' }, jig]}>
      <Animated.View style={steam}>
        <Text style={{ fontSize: 22, lineHeight: 28 }}>♨️</Text>
      </Animated.View>
      <View style={{ width: 120, height: 70, borderBottomLeftRadius: 50, borderBottomRightRadius: 50, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.grape, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', top: -2, left: -12, right: -12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.ink2 }} />
        <Text style={{ fontSize: 18, lineHeight: 24, marginTop: 8 }}>🫧</Text>
      </View>
    </Animated.View>
  );
}

function Recipe({ r, idx, seed, pace, onDone }: { r: OrderItem; idx: number; seed: number; pace: GameProps['pace']; onDone: (mistakes: number) => void }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const cards = useMemo(() => scramble(r.items.map((text, id) => ({ id, text })), new Rng(seed + idx), (a, b) => a.text === b.text), [r, seed, idx]);
  const [c, tap] = useReducer((st: CookState, text: string) => cookTap(st, text), r.items, cookInit);
  const [used, setUsed] = useState<number[]>([]);
  const [potY, setPotY] = useState(120);
  const [w, setW] = useState(320);
  const wobble = useWobble(c.lastWrong ?? 0);
  const done = cookDone(c);
  const stuck = (c.lastWrong ?? 0) >= 2;

  useEffect(() => {
    if (!done) return;
    learnFx.win();
    fx.burst(w / 2, potY, { emoji: DISHES[idx % DISHES.length]!, big: true });
    if (c.mistakes === 0) fx.coins(w / 2, potY, 3);
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const press = (card: { id: number; text: string }) => {
    if (done) return;
    const right = r.items[c.done] === card.text;
    if (right) {
      learnFx.splash();
      setUsed((u) => [...u, card.id]);
      fx.text(w / 2, potY - 40, `${c.done + 1}/${r.items.length}`, palette.mint);
    } else learnFx.bad();
    tap(card.text);
  };
  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setPotY(e.nativeEvent.layout.y + 136);
  };

  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ gap: 12 }}>
      <QuestionCard>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="tiny" muted>
              {r.letters ? 'SOPA DE LETRAS: ORDÉNALAS' : `RECETA ${idx + 1}: ORDENA LOS PASOS`}
            </Text>
            <Text variant="h3">{r.prompt}</Text>
          </View>
          <SpeakButton text={r.prompt} />
        </View>
      </QuestionCard>
      <View onLayout={onLayout} style={{ height: 180, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, paddingBottom: 12 }}>
        {done && <Sunburst size={300} style={{ position: 'absolute', top: -60, alignSelf: 'center' }} />}
        <Critter id="pompon" mood={done ? 'party' : c.lastWrong ? 'oops' : c.done ? 'happy' : 'idle'} size={80} react={`${c.done}-${c.mistakes}`} />
        {done ? (
          <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(8).stiffness(220).mass(1)}>
            <Text style={{ fontSize: 80, lineHeight: 96 }}>{DISHES[idx % DISHES.length]}</Text>
          </Animated.View>
        ) : (
          <Pot bubbling={c.done} />
        )}
        <View style={{ position: 'absolute', left: 10, top: 8, right: 10 }}>
          <ProgressBar value={c.done / r.items.length} color={palette.tangerine} height={10} />
        </View>
      </View>
      {/* steps already in the pot */}
      {c.done > 0 && (
        <View style={{ flexDirection: r.letters ? 'row' : 'column', flexWrap: 'wrap', gap: 6, justifyContent: r.letters ? 'center' : 'flex-start' }}>
          {r.items.slice(0, c.done).map((t, i) => (
            <Animated.View key={`${t}-${i}`} entering={reduced ? undefined : ZoomIn.springify()}>
              <Pill color={palette.mint}>
                <Text variant={r.letters ? 'h3' : 'small'} color={palette.ink}>
                  {r.letters ? t : `${i + 1}. ${t}`}
                </Text>
              </Pill>
            </Animated.View>
          ))}
        </View>
      )}
      {!done && (
        <Animated.View style={[{ flexDirection: r.letters ? 'row' : 'column', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }, wobble]}>
          {cards.map((card, k) => {
            if (used.includes(card.id)) return null;
            const hint = stuck && r.items[c.done] === card.text;
            return (
              <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={card.text} onPress={() => press(card)} style={({ pressed }) => ({ transform: [{ translateY: pressed ? 2 : 0 }] })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, minWidth: r.letters ? 48 : undefined, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, borderWidth: hint ? 3 : 2, borderColor: hint ? palette.tangerine : theme.colors.border, backgroundColor: hint ? palette.sunshine : candy[k % candy.length], boxShadow: `3px 3px 0px ${theme.colors.shadow}` }}>
                  {!r.letters && <Text style={{ fontSize: 20, lineHeight: 26 }}>{INGREDIENTS[(card.id + idx) % INGREDIENTS.length]}</Text>}
                  <Text variant={r.letters ? 'h2' : 'bodyBold'} color={palette.ink} style={r.letters ? undefined : { flexShrink: 1 }}>
                    {card.text}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Animated.View>
      )}
      {!done && !!c.lastWrong && (
        <Text variant="bodyBold" center>
          {stuck ? 'Chef Pompón te marcó el siguiente paso 👨‍🍳✨' : 'Ese paso va después 😉 ¿Cuál va ahora?'}
        </Text>
      )}
      {done && (
        <View style={{ gap: 10 }}>
          <YayBanner text={c.mistakes === 0 ? '¡Receta perfecta! 🌟' : '¡Plato listo! 😋'} sub={r.explanation && !r.letters ? r.explanation : r.letters ? r.explanation : null} />
          <Button label="Siguiente receta" onPress={() => onDone(c.mistakes)} />
        </View>
      )}
    </Animated.View>
  );
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, missed, onFinish, pace } = props;
  const bank = useCoinBank();
  const recipes = useMemo(() => pickRecipes(pack, seed, missed), [pack, seed, missed]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [perfect, setPerfect] = useState(0);
  const [coins, setCoins] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  useFinishWhen(done, () => {
    bank(coins);
    return { score, correct: perfect, total: recipes.length, missedIds, questionIds: recipes.map((r) => r.id.replace(/#s$/, '')), coins: coins || undefined, headline: perfect === recipes.length ? '¡Eres chef estrella! 👨‍🍳🌟' : undefined };
  }, onFinish);

  const r = recipes[index];
  if (!r) return null;
  const finishRecipe = (mistakes: number) => {
    setScore((s) => s + Math.max(30, 100 + r.items.length * 10 - mistakes * 20));
    if (mistakes === 0) {
      setPerfect((p) => p + 1);
      setCoins((c) => c + 3);
    } else setMissedIds((m) => [...m, r.id.replace(/#s$/, '')]);
    if (index + 1 >= recipes.length) setDone(true);
    else setIndex(index + 1);
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
        <Pill>
          <Text variant="small">
            {index + 1}/{recipes.length}
          </Text>
        </Pill>
        <ProgressBar value={index / recipes.length} style={{ flex: 1 }} />
        <CoinCounter value={coins} />
      </View>
      <Recipe key={r.id + index} r={r} idx={index} seed={seed} pace={pace} onDone={finishRecipe} />
    </View>
  );
}

export default function CookingGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
