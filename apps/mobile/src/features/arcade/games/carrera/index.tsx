import { useEffect, useRef, useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, Pandi } from '../../characters';
import { BUFFER_HEADER, hideSprite, Sprite, SPRITE_STRIDE, useFixedLoop, writeSprite } from '../../engine/arena';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { Emitter } from '../../fx/emitter';
import type { GameDef, GameProps, PlayerProfile } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, starsFor, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { botSteer, CAR_Y, initRace, laneX, LANE_W, raceRanking, RH, roadScore, RW, steer, stepRace, type Road } from './logic';

const SLOT_CAR = 0;
const SLOT_SCROLL = 1;
const KIND_SLOTS = [4, 3, 5, 2]; // cones, puddles, coins, stars
const KIND_FIRST = [2, 6, 9, 14];
const SLOTS = 16;

function Car({ player, px, solo }: { player: PlayerProfile; px: (u: number) => number; solo: boolean }) {
  return (
    <View style={{ width: px(12), height: px(17), alignItems: 'center' }}>
      {/* wheels */}
      {[2, 11].map((y) => (
        <View key={y} style={{ position: 'absolute', top: px(y), left: 0, right: 0, height: px(3.5), flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ width: px(2.4), height: px(3.5), borderRadius: px(1), backgroundColor: palette.ink }} />
          <View style={{ width: px(2.4), height: px(3.5), borderRadius: px(1), backgroundColor: palette.ink }} />
        </View>
      ))}
      <View style={{ position: 'absolute', top: px(1), left: px(1.4), right: px(1.4), bottom: 0, borderRadius: px(3.5), backgroundColor: player.color, borderWidth: 2, borderColor: palette.ink }}>
        <View style={{ marginTop: px(1.5), marginHorizontal: px(1.6), height: px(2.6), borderRadius: px(1), backgroundColor: palette.cream, borderWidth: 1.5, borderColor: palette.ink }} />
        <View style={{ position: 'absolute', bottom: px(1), left: px(2), right: px(2), height: px(1.5), borderRadius: px(1), backgroundColor: palette.ink, opacity: 0.4 }} />
      </View>
      <View style={{ position: 'absolute', top: px(4.5) }}>{solo ? <Pandi size={px(9)} scarf={false} /> : <Critter size={px(9)} shadow={false} look={{ body: 'round', color: player.color, ears: 'round', accent: palette.cream }} />}</View>
    </View>
  );
}

function Lines({ frame, scale }: { frame: SharedValue<number[]>; scale: number }) {
  const style = useAnimatedStyle(() => {
    const dist = frame.value[BUFFER_HEADER + SLOT_SCROLL * SPRITE_STRIDE] ?? 0;
    return { transform: [{ translateY: ((dist % 20) - 20) * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: RW * scale, height: (RH + 20) * scale }, style]}>
      {[1, 2].map((l) =>
        Array.from({ length: 6 }, (_, i) => <View key={`${l}-${i}`} style={{ position: 'absolute', left: (LANE_W * l - 0.8) * scale, top: i * 20 * scale, width: 1.6 * scale, height: 9 * scale, borderRadius: scale, backgroundColor: palette.cream, opacity: 0.85 }} />),
      )}
      {Array.from({ length: 12 }, (_, i) => (
        <View key={`e${i}`} style={{ position: 'absolute', left: 0, top: i * 10 * scale, width: 2.2 * scale, height: 5 * scale, backgroundColor: i % 2 ? palette.danger : palette.cream }} />
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <View key={`f${i}`} style={{ position: 'absolute', right: 0, top: i * 10 * scale, width: 2.2 * scale, height: 5 * scale, backgroundColor: i % 2 ? palette.danger : palette.cream }} />
      ))}
    </Animated.View>
  );
}

function RoadField({
  frame,
  scale,
  emitter,
  player,
  solo,
  onSteer,
  fieldRef,
  onFieldLayout,
}: {
  frame: SharedValue<number[]>;
  scale: number;
  emitter: Emitter;
  player: PlayerProfile;
  solo: boolean;
  onSteer: (dir: -1 | 1) => void;
  fieldRef: ReturnType<typeof useFieldOrigin>['ref'];
  onFieldLayout: () => void;
}) {
  const px = (u: number) => u * scale;
  const onPressIn = (e: GestureResponderEvent) => onSteer(e.nativeEvent.locationX < (RW * scale) / 2 ? -1 : 1);
  return (
    <View ref={fieldRef} collapsable={false} onLayout={onFieldLayout}>
      <Pressable onPressIn={onPressIn} accessibilityRole="button" accessibilityLabel={`Carretera de ${player.name}: toca a la izquierda o derecha para cambiar de pista`}>
        <PlayField W={RW} H={RH} scale={scale} frame={frame} bg={palette.ink2}>
          <Lines frame={frame} scale={scale} />
          {Array.from({ length: KIND_SLOTS[0] }, (_, i) => (
            <Sprite key={`c${i}`} frame={frame} slot={KIND_FIRST[0] + i} size={10} scale={scale}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ width: 0, height: 0, borderLeftWidth: px(3.2), borderRightWidth: px(3.2), borderBottomWidth: px(7), borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: palette.tangerine }} />
                <View style={{ width: px(8), height: px(1.8), backgroundColor: palette.cream, borderWidth: 1.5, borderColor: palette.ink, borderRadius: px(0.6) }} />
              </View>
            </Sprite>
          ))}
          {Array.from({ length: KIND_SLOTS[1] }, (_, i) => (
            <Sprite key={`p${i}`} frame={frame} slot={KIND_FIRST[1] + i} size={14} scale={scale}>
              <View style={{ width: px(13), height: px(7), borderRadius: px(4), backgroundColor: palette.sky, borderWidth: 2, borderColor: palette.ink, opacity: 0.9 }} />
            </Sprite>
          ))}
          {Array.from({ length: KIND_SLOTS[2] }, (_, i) => (
            <Sprite key={`m${i}`} frame={frame} slot={KIND_FIRST[2] + i} size={7} scale={scale}>
              <View style={{ width: px(6), height: px(6), borderRadius: px(3), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: px(1.2), height: px(2.8), borderRadius: 1, backgroundColor: palette.tangerine }} />
              </View>
            </Sprite>
          ))}
          {Array.from({ length: KIND_SLOTS[3] }, (_, i) => (
            <Sprite key={`s${i}`} frame={frame} slot={KIND_FIRST[3] + i} size={8} scale={scale}>
              <Text style={{ fontSize: px(6.5), lineHeight: px(8) }}>⭐</Text>
            </Sprite>
          ))}
          <Sprite frame={frame} slot={SLOT_CAR} size={18} scale={scale}>
            <Car player={player} px={px} solo={solo} />
          </Sprite>
          <ParticleLayer emitter={emitter} />
        </PlayField>
      </Pressable>
    </View>
  );
}

function SteerButtons({ player, onSteer, size }: { player: PlayerProfile; onSteer: (dir: -1 | 1) => void; size: number }) {
  const { theme } = useTheme();
  const btn = (dir: -1 | 1) => (
    <Pressable
      onPressIn={() => onSteer(dir)}
      accessibilityRole="button"
      accessibilityLabel={`${dir < 0 ? 'Izquierda' : 'Derecha'} (${player.name})`}
      style={({ pressed }) => ({
        width: size,
        height: size * 0.8,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: player.color,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }],
        boxShadow: pressed ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
      })}
    >
      <Text style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }} color={palette.ink}>
        {dir < 0 ? '◀' : '▶'}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'center' }}>
      {btn(-1)}
      {btn(1)}
    </View>
  );
}

type RoadHud = { score: number; lives: number; coins: number; out: boolean };
type ToLayer = (x: number, y: number) => { x: number; y: number };

/** One player's road: owns its field origin (for popups), header and steer buttons. */
function Lane({
  index,
  frame,
  scale,
  emitter,
  player,
  solo,
  cpu,
  score,
  lives,
  out,
  over,
  onSteer,
  registerField,
}: {
  index: number;
  frame: SharedValue<number[]>;
  scale: number;
  emitter: Emitter;
  player: PlayerProfile;
  solo: boolean;
  cpu: boolean;
  score: number;
  lives: number;
  out: boolean;
  over: boolean;
  onSteer: (p: number, dir: -1 | 1) => void;
  registerField: (i: number, toLayer: ToLayer) => void;
}) {
  const { ref: fieldRef, onLayout: onFieldLayout, toLayer } = useFieldOrigin();
  useEffect(() => {
    registerField(index, toLayer);
  }, [registerField, index, toLayer]);
  const steerMe = (d: -1 | 1) => onSteer(index, d);
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      {!solo && <LaneHeader player={player} score={score} lives={lives} out={out} />}
      <View>
        <RoadField frame={frame} scale={scale} emitter={emitter} player={player} solo={solo} onSteer={steerMe} fieldRef={fieldRef} onFieldLayout={onFieldLayout} />
        {over && out && <FieldMessage emoji="💥" text="¡Chocaste!" />}
      </View>
      {!solo && !cpu && <SteerButtons player={player} onSteer={steerMe} size={56} />}
      {!solo && cpu && <View style={{ height: 45 }} />}
    </View>
  );
}

function LaneHeader({ player, score, lives, out }: { player: PlayerProfile; score: number; lives: number; out: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: player.color }}>
      <Text style={{ fontSize: 15 }}>{player.emoji}</Text>
      <Text variant="bodyBold" color={palette.ink}>
        {fmt(score)}
      </Text>
      <Text variant="tiny" color={palette.ink}>
        {out ? '💥' : '❤️'.repeat(Math.max(0, lives))}
      </Text>
    </View>
  );
}

function hudOf(s: ReturnType<typeof initRace>) {
  return { roads: s.roads.map((r): RoadHud => ({ score: roadScore(r), lives: r.lives, coins: r.coins, out: r.out })), time: s.timeLimit ? Math.max(0, Math.ceil(s.timeLimit - s.t)) : 0 };
}

function packRoads(s: ReturnType<typeof initRace>, fbs: ReturnType<typeof useFrameBuffer>[]) {
  s.roads.forEach((r: Road, i) => {
    const { buf, push } = fbs[i];
    const target = laneX(r.lane);
    const wiggle = r.slip > 0 ? Math.sin(r.slip * 30) * 0.4 : 0;
    const blink = r.invuln > 0 && Math.floor(r.invuln * 12) % 2 === 0;
    if (blink || r.out) {
      if (r.out) writeSprite(buf, SLOT_CAR, r.x, CAR_Y, 0.9, 2.6);
      else hideSprite(buf, SLOT_CAR);
    } else writeSprite(buf, SLOT_CAR, r.x, CAR_Y, r.shield > 0 ? 1.12 : 1, (target - r.x) * 0.05 + wiggle);
    writeSprite(buf, SLOT_SCROLL, r.dist, 0, 0);
    const used = [0, 0, 0, 0];
    for (const o of r.objects) {
      if (!o.active || used[o.kind] >= KIND_SLOTS[o.kind]) continue;
      const spin = o.kind === 2 ? 0.8 + Math.abs(Math.sin(s.t * 6 + o.lane)) * 0.3 : 1;
      writeSprite(buf, KIND_FIRST[o.kind] + used[o.kind], laneX(o.lane), o.y, spin, o.kind === 3 ? s.t * 3 : 0);
      used[o.kind]++;
    }
    for (let k = 0; k < 4; k++) for (let j = used[k]; j < KIND_SLOTS[k]; j++) hideSprite(buf, KIND_FIRST[k] + j);
    push();
  });
}

function CarreraGame({ setup, paused, fx, onFinish }: GameProps) {
  const stage = useStage();
  const players = setup.players.slice(0, 2);
  const count = setup.mode === 'local-multi' ? Math.max(1, players.length) : 1;
  const solo = count === 1;
  const [init] = useState(() => initRace(setup.seed, setup.difficulty, count));
  const sim = useRef(init);
  const fb0 = useFrameBuffer(SLOTS);
  const fb1 = useFrameBuffer(SLOTS);
  const em0 = useEmitter();
  const em1 = useEmitter();
  const fbs = [fb0, fb1];
  const ems = [em0, em1];
  const fields = useRef<(ToLayer | undefined)[]>([]);
  const ticks = useRef(0);
  const lastHud = useRef('');
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [over, setOver] = useState(false);
  const [hud, setHud] = useState(() => ({ roads: init.roads.map((r): RoadHud => ({ score: 0, lives: r.lives, coins: 0, out: false })), time: init.timeLimit }));

  const ctrl = solo ? 0 : 64;
  const availW = solo ? stage.width - 12 : (stage.width - 24) / 2;
  const availH = stage.height - ctrl - (solo ? 0 : 36) - 8;
  const scale = worldScale(availW, availH, RW, RH);
  const px = (u: number) => u * scale;

  const registerField = (i: number, toLayer: ToLayer) => {
    fields.current[i] = toLayer;
  };
  const layerPoint = (i: number, x: number, y: number) => {
    const f = fields.current[i];
    return f ? f(x, y) : { x, y };
  };

  useEffect(() => {
    packRoads(sim.current, [fb0, fb1]);
  }, [fb0, fb1]);

  const doSteer = (p: number, dir: -1 | 1) => {
    if (!started) {
      setStarted(true);
      fx.play('go');
      return;
    }
    if (paused || players[p]?.cpu) return;
    steer(sim.current, p, dir);
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    ticks.current += 1;
    if (s.over) {
      packRoads(s, fbs);
      return;
    }
    // CPU seats react a few times per second
    if (ticks.current % 9 === 0) {
      s.roads.forEach((road, i) => {
        if (!players[i]?.cpu) return;
        const d = botSteer(road, setup.difficulty);
        if (d) steer(s, i, d);
      });
    }
    stepRace(s, dt);
    s.roads.forEach((r, i) => {
      const em = ems[i];
      if (!r.out && ticks.current % 4 === 0) em.trail(px(r.x + (i ? 1 : -1) * 2), px(CAR_Y + 9), r.shield > 0 ? palette.sunshine : palette.cream, px(r.shield > 0 ? 3 : 2));
      if (!r.events.length) return;
      const human = !players[i]?.cpu;
      for (const e of r.events) {
        const ex = px(e.x);
        const ey = px(e.y);
        switch (e.type) {
          case 'steer':
            if (human) fx.play('whoosh', { volume: 0.5 });
            em.burst(px(r.x), px(CAR_Y + 8), { count: 4, colors: [palette.cream], speed: px(25), gravity: 0, size: px(2), life: 0.3 });
            break;
          case 'coin': {
            if (human) fx.play('coin', { pitch: 1 + Math.min(0.5, juice.combo * 0.05) });
            em.sparkle(ex, ey, [palette.sunshine, palette.tangerine]);
            const p = layerPoint(i, ex, ey);
            juice.popup(`+${e.value}`, p.x, p.y, { color: palette.sunshine });
            if (solo) {
              const n = juice.comboHit();
              if (n > 0 && n % 8 === 0) juice.banner(`¡COMBO x${n}!`, { emoji: '🪙' });
            }
            break;
          }
          case 'shield': {
            fx.play('power');
            em.ring(ex, ey, palette.sunshine, px(30));
            em.burst(ex, ey, { kind: 'star', count: 6, colors: [palette.sunshine], speed: px(50) });
            const p = layerPoint(i, ex, ey);
            juice.popup('¡Escudo!', p.x, p.y, { color: palette.sunshine, big: true });
            break;
          }
          case 'block':
            fx.play('boing');
            em.ring(ex, ey, palette.sky, px(24));
            break;
          case 'slip':
            fx.play('splash');
            em.burst(ex, ey, { count: 12, colors: [palette.sky, palette.cream], speed: px(50), gravity: px(80), size: px(2.4) });
            break;
          case 'crash':
            fx.play('hit');
            if (human) fx.haptic('heavy');
            juice.shake(solo ? 10 : 6);
            juice.flash(palette.danger, 0.18);
            juice.hitStop(90);
            if (solo) juice.comboReset();
            em.smoke(ex, ey);
            em.burst(ex, ey, { count: 10, colors: [palette.tangerine, palette.cream], speed: px(70), gravity: px(120), size: px(2.4) });
            break;
          case 'out':
            em.burst(ex, ey, { kind: 'star', count: 6, colors: [palette.sunshine, palette.cream], speed: px(40) });
            break;
          case 'speedup':
            if (i === 0) {
              juice.banner('¡Más rápido! 🏎️', { color: palette.sky });
              fx.play('levelup');
            }
            break;
        }
      }
      r.events.length = 0;
    });
    if (s.over && !ending) {
      juice.slowMo(1000, 0.3);
      fx.play(solo ? 'lose' : 'win');
      setEnding(true);
    }
    packRoads(s, fbs);
    const h = hudOf(s);
    const key = JSON.stringify(h);
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud(h);
    }
  });

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => setOver(true), 1200);
    return () => clearTimeout(t);
  }, [ending]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(() => {
      if (solo) {
        const score = roadScore(s.roads[0]);
        onFinish({ score, won: score > 0, stars: starsFor(score, 150, 400, 900), summary: `Recorriste ${fmt(Math.floor(s.roads[0].dist / 10))} metros y juntaste ${fmt(s.roads[0].coins)} monedas` });
      } else {
        const ranking = raceRanking(s);
        const w = ranking[0];
        const tie = roadScore(s.roads[0]) === roadScore(s.roads[1]);
        onFinish({
          ranking,
          draw: tie,
          won: !players[w]?.cpu,
          score: players.filter((p) => !p.cpu).length === 1 ? roadScore(s.roads[players.findIndex((p) => !p.cpu)]) : undefined,
          summary: tie ? '¡Llegaron empatados!' : `${players[w].emoji} ${players[w].name} hizo ${fmt(roadScore(s.roads[w]))} puntos`,
        });
      }
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useWebKeys((code) => {
    const isL = LEFT_KEYS.includes(code);
    const isR = RIGHT_KEYS.includes(code);
    if (code === 'Space' && !started) {
      setStarted(true);
      return true;
    }
    if (!isL && !isR) return false;
    const dir: -1 | 1 = isL ? -1 : 1;
    if (solo) doSteer(0, dir);
    else doSteer(code.startsWith('Key') ? 0 : 1, dir);
    return true;
  });

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 8 }}>
      {solo ? (
        <HudRow>
          <StatPill label="Puntos" value={fmt(hud.roads[0].score)} icon="🏁" color={palette.sunshine} />
          <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.roads[0].lives)) || '—'} />
          <StatPill label="Monedas" value={hud.roads[0].coins} icon="🪙" />
        </HudRow>
      ) : (
        <HudRow>
          <StatPill label="Tiempo" value={hud.time} icon="⏱" color={hud.time <= 10 ? palette.danger : palette.sunshine} />
        </HudRow>
      )}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }} onLayout={stage.onLayout}>
        {scale > 0 &&
          init.roads.map((_, i) => (
            <Lane
              key={i}
              index={i}
              frame={fbs[i].frame}
              scale={scale}
              emitter={ems[i]}
              player={players[i] ?? players[0]}
              solo={solo}
              cpu={!!players[i]?.cpu}
              score={solo ? 0 : (hud.roads[i]?.score ?? 0)}
              lives={solo ? 0 : (hud.roads[i]?.lives ?? 0)}
              out={hud.roads[i]?.out ?? false}
              over={over}
              onSteer={doSteer}
              registerField={registerField}
            />
          ))}
        {!started && scale > 0 && (
          <StartOverlay emoji="🏎️" title="Carrera Loca" hint={solo ? 'Toca a la izquierda o derecha de la pista (o usa las flechas) para cambiar de carril.' : 'Cada uno maneja su auto con sus botones ◀ ▶ (compu: A/D y flechas). ¡60 segundos!'} onStart={() => doSteer(0, 1)} />
        )}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const px = (u: number) => (u * size) / 18;
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <Car player={{ name: 'Pandi', emoji: '🐼', color: palette.tangerine }} px={px} solo />
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'carrera',
  title: 'Carrera Loca',
  tagline: 'Esquiva conos y junta monedas en tu auto',
  emoji: '🏎️',
  color: palette.sky,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Tu auto avanza solito. Cambia de carril tocando a la izquierda o a la derecha de la pista.',
    'Esquiva los conos 🔺: si chocas pierdes una vida. Los charcos 💧 te hacen patinar.',
    'Junta monedas 🪙 para sumar puntos. La estrella ⭐ te da un escudo por un ratito.',
    'Fiesta: dos jugadores, cada uno con su pista y sus botones. Gana quien tenga más puntos al terminar el tiempo.',
    'En Fácil tienes 5 vidas y todo va más lento.',
  ],
  component: CarreraGame,
};
