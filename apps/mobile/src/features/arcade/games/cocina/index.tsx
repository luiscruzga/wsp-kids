import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { BounceInDown, FadeOut, ZoomIn, ZoomOut } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, type CritterLook, type Mood } from '../../characters';
import { JuicyPressable, useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef, GameProps } from '../../types';
import { fmt, formatClock, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, StartOverlay } from '../atrapa/ui';
import { addIngredient, clearPlate, cocinaStars, DIFF, initCocina, INGREDIENTS, serve, SHIFT_SECONDS, SLOTS, stepCocina, undoIngredient, type CocinaState, type Customer } from './logic';

export const CUSTOMER_LOOKS: CritterLook[] = [
  { body: 'round', color: palette.sky, ears: 'round', accent: palette.sunshine, accessory: 'cap' },
  { body: 'bean', color: palette.mint, ears: 'antenna', accent: palette.bubblegum },
  { body: 'drop', color: palette.bubblegum, ears: 'none', accessory: 'bow', pattern: 'spots', accent: palette.cream },
  { body: 'square', color: palette.sunshine, ears: 'cat', accessory: 'glasses', accent: palette.tangerine },
  { body: 'round', color: palette.grape, ears: 'horns', pattern: 'belly', accent: palette.sunshine },
  { body: 'bean', color: palette.lime, ears: 'bunny', accessory: 'flower', accent: palette.bubblegum },
];

const TICK = 0.1;

function moodFor(c: Customer): Mood {
  const f = c.patience / c.maxPatience;
  return f > 0.6 ? 'happy' : f > 0.3 ? 'brave' : 'sad';
}

function OrderStack({ order, size }: { order: number[]; size: number }) {
  return (
    <View style={{ alignItems: 'center' }}>
      {[...order].reverse().map((ing, i) => (
        <Text key={i} style={{ fontSize: size, lineHeight: size * 1.05, marginTop: i ? -size * 0.35 : 0 }}>
          {INGREDIENTS[ing].emoji}
        </Text>
      ))}
    </View>
  );
}

function CustomerCard({ c, width }: { c: Customer; width: number }) {
  const { theme } = useTheme();
  const f = c.patience / c.maxPatience;
  const bar = f > 0.6 ? palette.mint : f > 0.3 ? palette.sunshine : palette.danger;
  const crit = Math.min(width * 0.7, 84);
  return (
    <Animated.View entering={ZoomIn.springify().damping(11).stiffness(220).mass(1)} exiting={ZoomOut.duration(180)} style={{ alignItems: 'center', gap: 4, width }}>
      <View style={{ minWidth: width * 0.62, paddingHorizontal: 6, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, boxShadow: `2px 2px 0px ${theme.colors.shadow}`, alignItems: 'center' }}>
        <OrderStack order={c.order} size={Math.min(26, width * 0.24)} />
      </View>
      <Critter look={CUSTOMER_LOOKS[c.look % CUSTOMER_LOOKS.length]} size={crit} mood={moodFor(c)} />
      <View style={{ width: width * 0.8, height: 10, borderRadius: 5, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(0, f) * 100}%`, height: '100%', backgroundColor: bar }} />
      </View>
    </Animated.View>
  );
}

function CocinaGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const stage = useStage();
  const [s, setS] = useState<CocinaState>(() => initCocina(setup.seed, setup.difficulty));
  const ref = useRef(s);
  const [started, setStarted] = useState(false);
  const slotAnchors = [useAnchor(), useAnchor(), useAnchor()];
  const { ref: plateAnchorRef, ...plateAnchor } = useAnchor();
  const plateJ = useJuicy({ reducedMotion });
  const finished = useRef(false);
  const lastSecond = useRef(SHIFT_SECONDS);

  const commit = (next: CocinaState) => {
    ref.current = next;
    setS(next);
  };

  useEffect(() => {
    if (!started || paused || s.over) return;
    const h = setInterval(() => {
      const { state, events } = stepCocina(ref.current, TICK);
      for (const e of events) {
        if (e.type === 'arrive') fx.play('boing', { volume: 0.6 });
        else {
          fx.play('lose', { volume: 0.5 });
          slotAnchors[e.slot]?.at((x, y) => juice.popup('¡Se fue! 😢', x, y, { color: palette.danger }));
          juice.comboReset();
        }
      }
      const left = Math.ceil(SHIFT_SECONDS - state.t);
      if (left !== lastSecond.current) {
        lastSecond.current = left;
        if (left <= 10 && left > 0) fx.play('tick', { pitch: 1 + (10 - left) * 0.05 });
        if (left === 10) juice.banner('¡Últimos 10 segundos!', { emoji: '⏰', color: palette.tangerine });
      }
      commit(state);
    }, TICK * 1000);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, paused, s.over]);

  useEffect(() => {
    if (!s.over || finished.current) return;
    finished.current = true;
    juice.slowMo(600);
    const stars = cocinaStars(s);
    const t = setTimeout(
      () =>
        onFinish({
          score: s.score,
          won: stars > 0,
          stars,
          summary: `Serviste ${fmt(s.served)} ${s.served === 1 ? 'pedido' : 'pedidos'} · mejor combo x${s.bestCombo}`,
        }),
      1100,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.over]);

  const canPlay = started && !paused && !s.over;

  const tapIngredient = (ing: number) => {
    if (!canPlay) return;
    const next = addIngredient(ref.current, ing);
    if (next === ref.current) {
      fx.play('buzz', { volume: 0.5 });
      plateJ.wobble();
      return;
    }
    fx.play('pop', { pitch: 1 + next.plate.length * 0.08 });
    fx.haptic('light');
    plateJ.squash(0.18);
    commit(next);
  };

  const doServe = () => {
    if (!canPlay) return;
    const { state, result } = serve(ref.current);
    if (result.kind === 'empty') {
      fx.play('buzz', { volume: 0.5 });
      plateJ.wobble();
      return;
    }
    if (result.kind === 'ok') {
      const a = slotAnchors[result.customer.slot];
      fx.play('coin');
      fx.play('match');
      fx.haptic('medium');
      a?.at((x, y) => {
        juice.burst(x, y, { count: 14, colors: [palette.sunshine], kind: 'dot', speed: 300 });
        juice.burst(x, y, { count: 4, kind: 'star', colors: [palette.sunshine] });
        juice.ring(x, y, palette.sunshine, 120);
        juice.popup(`+${result.points}`, x, y - 20, { big: state.combo >= 3 });
      });
      juice.comboSet(state.combo);
      if (state.combo > 0 && state.combo % 5 === 0) juice.banner(`¡COMBO x${state.combo}!`, { emoji: '🔥' });
      if (state.level > ref.current.level) {
        fx.play('levelup');
        juice.banner(`¡Nivel ${state.level}!`, { emoji: '👩‍🍳', color: palette.mint });
      }
      plateJ.pop();
    } else {
      fx.bad();
      juice.shake(5);
      juice.flash(palette.danger, 0.14);
      juice.comboReset();
      plateJ.wobble();
      slotAnchors[result.customer.slot]?.at((x, y) => juice.popup('¡Eso no pedí! 😣', x, y, { color: palette.danger }));
    }
    commit(state);
  };

  const pool = DIFF[setup.difficulty].pool;
  const w = stage.width || 320;
  const slotW = Math.min(150, (w - 24) / SLOTS);
  const btn = Math.max(48, Math.min(72, (w - 16 - 8 * 3) / 4));
  const left = SHIFT_SECONDS - s.t;

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }} onLayout={stage.onLayout}>
      <HudRow>
        <StatPill icon="🪙" label="Puntos" value={fmt(s.score)} color={palette.sunshine} />
        <StatPill icon="⏱" label="Turno" value={formatClock(left)} color={left <= 10 ? palette.danger : undefined} />
        <StatPill icon="🍽️" label="Pedidos" value={s.served} />
        <StatPill icon="⭐" label="Nivel" value={s.level} />
      </HudRow>

      {/* counter with customers */}
      <View style={{ flex: 1, minHeight: 170, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sky, overflow: 'hidden', boxShadow: `4px 4px 0px ${theme.colors.shadow}` }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 34, backgroundColor: palette.tangerine, borderTopWidth: 2, borderColor: palette.ink }} />
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', paddingBottom: 18 }}>
          {Array.from({ length: SLOTS }, (_, slot) => {
            const c = s.customers.find((x) => x.slot === slot);
            return (
              <View key={slot} ref={slotAnchors[slot].ref} collapsable={false} style={{ width: slotW, alignItems: 'center', justifyContent: 'flex-end' }}>
                {c ? <CustomerCard key={c.id} c={c} width={slotW} /> : <Text style={{ fontSize: 22, opacity: 0.35 }}>🪑</Text>}
              </View>
            );
          })}
        </View>
      </View>

      {/* plate */}
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Animated.View ref={plateAnchorRef} collapsable={false} style={[{ width: 170, minHeight: 92, alignItems: 'center', justifyContent: 'flex-end' }, plateJ.style]}>
          <View style={{ alignItems: 'center', marginBottom: -8 }}>
            {[...s.plate].reverse().map((ing, i) => (
              <Animated.View key={`${s.plate.length - i}-${ing}`} entering={reducedMotion ? undefined : BounceInDown.duration(420)} exiting={FadeOut.duration(120)} style={{ marginTop: i ? -14 : 0 }}>
                <Text style={{ fontSize: 34, lineHeight: 38 }}>{INGREDIENTS[ing].emoji}</Text>
              </Animated.View>
            ))}
          </View>
          <View style={{ width: 160, height: 22, borderRadius: 11, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper, boxShadow: `3px 3px 0px ${palette.ink}` }} />
        </Animated.View>
        <Text variant="small" muted center>
          {s.plate.length ? 'Arma el pedido de abajo hacia arriba y toca Servir' : 'Toca los ingredientes en orden 👇'}
        </Text>
      </View>

      {/* ingredients */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {INGREDIENTS.slice(0, pool).map((ing, i) => (
          <JuicyPressable key={ing.name} label={ing.name} onPress={() => tapIngredient(i)} sound={false} bg={theme.colors.surface} style={{ width: btn, height: btn }}>
            <Text style={{ fontSize: btn * 0.5, lineHeight: btn * 0.62 }}>{ing.emoji}</Text>
          </JuicyPressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
        <JuicyPressable label="Quitar el último" onPress={() => canPlay && (commit(undoIngredient(ref.current)), fx.play('drop'))} style={{ paddingHorizontal: 14, height: 48 }}>
          <Text variant="bodyBold">↩️ Quitar</Text>
        </JuicyPressable>
        <JuicyPressable label="Vaciar el plato" onPress={() => canPlay && (commit(clearPlate(ref.current)), fx.play('whoosh'))} style={{ paddingHorizontal: 14, height: 48 }}>
          <Text variant="bodyBold">🗑️</Text>
        </JuicyPressable>
        <JuicyPressable label="Servir" onPress={doServe} bg={palette.mint} style={{ paddingHorizontal: 22, height: 48 }}>
          <Text variant="bodyBold" color={palette.ink}>
            🛎️ ¡Servir!
          </Text>
        </JuicyPressable>
      </View>

      {!started && (
        <StartOverlay
          emoji="👩‍🍳"
          title="Cocina Loca"
          hint="Los bichitos te piden comida. Apila los ingredientes en el orden del globito y toca Servir antes de que se aburran."
          onStart={() => {
            fx.play('go');
            setStarted(true);
          }}
        />
      )}
      {s.over && <FieldMessage emoji="🛎️" text="¡Fin del turno!" />}
    </View>
  );
}

function CocinaThumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <Animated.View style={[{ alignItems: 'center' }, j.style]}>
      <Critter look={{ body: 'round', color: palette.sunshine, ears: 'round', accessory: 'chef', accent: palette.tangerine }} size={size} />
    </Animated.View>
  );
}

export const def: GameDef = {
  id: 'cocina',
  title: 'Cocina Loca',
  tagline: 'Prepara los pedidos de los bichitos',
  emoji: '👩‍🍳',
  color: palette.tangerine,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: CocinaThumb,
  rules: [
    'Llegan bichitos con un globito que muestra su pedido.',
    'Toca los ingredientes en orden, de abajo hacia arriba, para armarlo en el plato.',
    'Toca ¡Servir! y el plato va al bichito que pidió eso. Si te equivocas, se impacienta un poquito.',
    'Atiende rápido para ganar más monedas y hacer combos. El turno dura 2 minutos.',
    'En Fácil los bichitos son muy pacientes y los pedidos son cortitos.',
  ],
  component: CocinaGame,
};
