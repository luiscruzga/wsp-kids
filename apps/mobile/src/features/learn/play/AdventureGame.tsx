import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ShoppingBag, Swords } from 'lucide-react-native';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { AppModal, Button, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { adventureInit, adventureReducer } from '../logic/adventure';
import { pickQuiz, quizPool } from '../logic/pool';
import { addCoins, getWallet, setWallet, WALLET_EMPTY, type Wallet } from '../store';
import { HATS, Hero, HERO_COLORS, Monster } from '../ui/Characters';
import { learnFx } from '../ui/fx';
import { Feedback, Hearts, OptionButton, Pill, ProgressBar, QuestionCard, type OptionState } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const walletKey = ['learn', 'wallet'] as const;

export function useWallet() {
  return useQuery({ queryKey: walletKey, queryFn: getWallet, staleTime: Infinity, networkMode: 'always' });
}

export function ShopModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { theme } = useTheme();
  const qc = useQueryClient();
  const toast = useToast();
  const wallet = useWallet().data ?? WALLET_EMPTY;
  const save = async (w: Wallet) => {
    await setWallet(w);
    qc.setQueryData(walletKey, w);
  };
  const buyOrUse = async (kind: 'hat' | 'color', id: string, price: number) => {
    const owned = price === 0 || wallet.owned.includes(id);
    if (!owned) {
      if (wallet.coins < price) return toast.show({ title: 'Te faltan monedas 🪙', message: `Necesitas ${price - wallet.coins} más. ¡Juega otra aventura!`, tone: 'info' });
      await save({ ...wallet, coins: wallet.coins - price, owned: [...wallet.owned, id], [kind]: id });
      learnFx.win();
      return toast.success('¡Listo! Ya es tuyo 🎉');
    }
    await save({ ...wallet, [kind]: wallet[kind] === id && kind === 'hat' ? null : id });
  };
  const tile = (key: string, label: string, emojiOrColor: string, price: number, selected: boolean, onPress: () => void, isColor: boolean) => {
    const owned = price === 0 || wallet.owned.includes(key);
    return (
      <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}${owned ? '' : `, ${price} monedas`}`} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <View style={{ width: 96, padding: 8, gap: 4, alignItems: 'center', borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: selected ? palette.sunshine : theme.colors.surface }}>
          {isColor ? <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: palette.ink, backgroundColor: emojiOrColor }} /> : <Text style={{ fontSize: 30, lineHeight: 38 }}>{emojiOrColor}</Text>}
          <Text variant="tiny" center numberOfLines={1} color={selected ? palette.ink : undefined}>
            {label}
          </Text>
          <Text variant="tiny" color={selected ? palette.ink : theme.colors.textMuted}>
            {owned ? (selected ? 'Puesto' : 'Tuyo') : `🪙 ${price}`}
          </Text>
        </View>
      </Pressable>
    );
  };
  return (
    <AppModal visible={visible} onClose={onClose} title="Tienda del héroe" subtitle={`Tienes 🪙 ${wallet.coins} monedas`} maxWidth={520}>
      <View style={{ alignItems: 'center' }}>
        <Hero color={HERO_COLORS.find((c) => c.id === wallet.color)?.color} hat={wallet.hat} size={84} />
      </View>
      <Text variant="h3">Gorros</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{HATS.map((h) => tile(h.id, h.label, h.emoji, h.price, wallet.hat === h.id, () => buyOrUse('hat', h.id, h.price), false))}</View>
      <Text variant="h3">Colores</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{HERO_COLORS.map((c) => tile(c.id, c.label, c.color, c.price, (wallet.color ?? 'tangerine') === c.id, () => buyOrUse('color', c.id, c.price), true))}</View>
      <Text variant="small" muted>
        Las monedas se ganan venciendo monstruos en Aventura. Son solo para jugar: no cuestan dinero.
      </Text>
    </AppModal>
  );
}

export default function AdventureGame({ pack, seed, paused, missed, onFinish, me, pace }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const qc = useQueryClient();
  const wallet = useWallet().data ?? WALLET_EMPTY;
  const [shop, setShop] = useState(false);
  const pool = useMemo(() => {
    const all = quizPool(pack, seed);
    return pickQuiz(all, seed, all.length, { missed });
  }, [pack, seed, missed]);
  const [s, dispatch] = useReducer(adventureReducer, null, () => adventureInit(pool, seed));
  const monster = s.stages[s.stage]!;
  const heroColor = HERO_COLORS.find((c) => c.id === wallet.color)?.color;

  useEffect(() => {
    if (s.phase !== 'hit' || paused) return;
    const t = setTimeout(() => dispatch({ type: 'continue' }), Math.max(s.monsterHp <= 0 ? 700 : 850, pace.advanceMs));
    return () => clearTimeout(t);
  }, [paused, s.phase, s.monsterHp, s.answered, pace.advanceMs]);

  useFinishWhen(
    s.phase === 'won' || s.phase === 'lost',
    () => {
      addCoins(s.coins).then((w) => qc.setQueryData(walletKey, w)).catch(() => {});
      return {
        score: s.coins * 10 + s.hearts * 50,
        correct: s.correct,
        total: Math.max(1, s.answered),
        missedIds: s.missed,
        questionIds: s.asked,
        coins: s.coins,
        stars: s.phase === 'lost' ? (s.stage >= Math.floor(s.stages.length / 2) ? 1 : 0) : s.hearts >= s.maxHearts - 1 ? 3 : s.hearts >= 2 ? 2 : 1,
        headline: s.phase === 'won' ? `¡Venciste a ${monster.name}! 🏆` : `${monster.name} ganó esta vez. ¡Inténtalo de nuevo!`,
      };
    },
    onFinish,
  );

  if (s.phase === 'map' || s.phase === 'stageClear') {
    return (
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text variant="h2" style={{ flex: 1 }}>
            {pack.theme.emoji} {pack.theme.world ?? pack.title}
          </Text>
          <Pill color={palette.sunshine}>
            <Text variant="small" color={palette.ink}>
              🪙 {wallet.coins + s.coins}
            </Text>
          </Pill>
        </View>
        {s.phase === 'stageClear' && (
          <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)}>
            <Feedback ok text={`¡Venciste a ${monster.name}! +20 🪙`} sub="¡Sigue así, la próxima zona te espera!" />
          </Animated.View>
        )}
        <View style={{ gap: 0, paddingVertical: 6 }}>
          {s.stages.map((m, i) => {
            const done = i < s.stage || (i === s.stage && s.phase === 'stageClear');
            const current = i === s.stage && s.phase === 'map';
            const left = i % 2 === 0;
            return (
              <View key={i} style={{ alignItems: left ? 'flex-start' : 'flex-end', paddingHorizontal: 24 }}>
                {i > 0 && <View style={{ height: 18, width: 2, borderLeftWidth: 3, borderStyle: 'dashed', borderColor: theme.colors.border, alignSelf: 'center' }} />}
                <Animated.View entering={reduced ? undefined : FadeInDown.delay(i * 60)} style={{ flexDirection: left ? 'row' : 'row-reverse', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: m.boss ? 64 : 52, height: m.boss ? 64 : 52, borderRadius: 32, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: done ? palette.mint : current ? palette.sunshine : theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', boxShadow: current ? `3px 3px 0px ${theme.colors.shadow}` : undefined }}>
                    <Text style={{ fontSize: m.boss ? 30 : 24, lineHeight: m.boss ? 36 : 30 }}>{done ? '✅' : current ? '⚔️' : m.boss ? '🏰' : '❔'}</Text>
                  </View>
                  <View>
                    <Text variant="bodyBold">{m.boss ? 'Jefe final' : `Zona ${i + 1}`}</Text>
                    <Text variant="small" muted>
                      {done ? `${m.name} vencido` : current ? `¡Aparece ${m.name}!` : '???'}
                    </Text>
                  </View>
                </Animated.View>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {s.phase === 'map' ? (
            <Button label="¡A la batalla!" icon={Swords} size="lg" onPress={() => dispatch({ type: 'enter' })} style={{ flexGrow: 1 }} />
          ) : (
            <Button label="Siguiente zona" iconRight={ArrowRight} size="lg" onPress={() => dispatch({ type: 'continue' })} style={{ flexGrow: 1 }} />
          )}
          <Button label="Tienda" icon={ShoppingBag} size="lg" variant="sunshine" onPress={() => setShop(true)} />
        </View>
        <ShopModal visible={shop} onClose={() => setShop(false)} />
      </View>
    );
  }

  const q = s.current;
  const stateFor = (i: number): OptionState => {
    if (s.phase === 'battle' || !q) return 'idle';
    if (i === q.answer) return 'right';
    if (i === s.chosen) return 'wrong';
    return 'dim';
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: pack.theme.color || palette.sky, padding: 12, gap: 8, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="bodyBold" color={palette.ink} style={{ flex: 1 }}>
            {monster.boss ? '👑 ' : ''}
            {monster.name}
          </Text>
          <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
            ❤️ {s.monsterHp}/{monster.hp}
          </Text>
          <ProgressBar value={s.monsterHp / monster.hp} color={palette.danger} style={{ width: 120 }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center' }}>
            <Hero avatarUrl={me?.avatarUrl} name={me?.displayName} color={heroColor} hat={wallet.hat} size={72} />
            <Hearts value={s.hearts} max={s.maxHearts} />
          </View>
          {s.phase === 'hit' && (
            <Animated.View entering={reduced ? undefined : ZoomIn.springify()}>
              <Text variant="h1" color={palette.ink}>
                {s.lastDamage > 1 ? '💥 ¡Crítico!' : '💥'}
              </Text>
            </Animated.View>
          )}
          <Monster color={monster.color} badge={monster.badge} boss={monster.boss} size={monster.boss ? 130 : 110} hurt={s.phase === 'hit' ? s.answered : 0} defeated={s.monsterHp <= 0} />
        </View>
      </View>
      {q && (
        <Animated.View key={s.cursor} entering={reduced ? undefined : FadeIn.duration(180)} style={{ gap: 10 }}>
          <QuestionCard>
            <Text variant="h3">{q.prompt}</Text>
          </QuestionCard>
          <View style={{ gap: 8, flexDirection: q.kind === 'tf' ? 'row' : 'column' }}>
            {q.options.map((o, i) => (
              <View key={i} style={q.kind === 'tf' ? { flex: 1 } : undefined}>
                <OptionButton
                  compact
                  label={q.kind === 'tf' ? (i === 0 ? '👍 Verdadero' : '👎 Falso') : o}
                  index={q.kind === 'tf' ? undefined : i}
                  state={stateFor(i)}
                  disabled={s.phase !== 'battle' || paused}
                  onPress={() => {
                    if (i === q.answer) learnFx.hit();
                    else learnFx.bad();
                    dispatch({ type: 'answer', choice: i });
                  }}
                />
              </View>
            ))}
          </View>
        </Animated.View>
      )}
      {s.phase === 'hurt' && q && (
        <View style={{ gap: 10 }}>
          <Feedback ok={false} text={`¡Auch! ${monster.name} te golpeó${s.healed ? ' y recuperó vida 💚' : ''}`} sub={`La respuesta era: ${q.options[q.answer]}${q.explanation ? ` · ${q.explanation}` : ''}`} />
          <Button label={s.hearts <= 0 ? 'Ver resultado' : 'Seguir peleando'} iconRight={ArrowRight} onPress={() => dispatch({ type: 'continue' })} />
        </View>
      )}
    </View>
  );
}
