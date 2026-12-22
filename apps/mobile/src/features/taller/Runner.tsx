/**
 * Plays a `GameSpec`: scene, hero, pooled emoji sprites and the HUD. The simulation lives in
 * `sim.ts`; this file only draws it (sprites are moved through one shared value, no React
 * re-render per frame) and turns sim events into sound and juice. Everything that talks to
 * the kid (score, lives, goal, active power-ups) sits ABOVE the field so nothing covers the action.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { Critter, type Mood } from '@/features/arcade/characters';
import { hideSprite, Sprite, useFixedLoop, writeSprite } from '@/features/arcade/engine/arena';
import { fx } from '@/features/arcade/fx';
import { useFieldMap } from '@/features/arcade/fx/anim';
import { juice } from '@/features/arcade/fx/juice';
import { DOWN_KEYS, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, UP_KEYS, useFrameBuffer, useWebKeys, worldScale } from '@/features/arcade/games/atrapa/ui';
import { fmt, formatClock, HudRow, StatPill, useStage } from '@/features/arcade/ui/kit';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { GROUND_Y, H, HERO, initSim, ITEM, newInput, PER_KIND, progress, starsOf, stepSim, W, type Sim } from './sim';
import { colorOf, EFFECT_INFO, goalLabel, MECHANIC_INFO, SCENE_INFO, type GameSpec } from './spec';

export interface RunResult {
  score: number;
  won: boolean;
  stars: number;
  caught: number;
  bestCombo: number;
  seconds: number;
}

const SLOT_HERO = 0;
const SLOT_SHIELD = 1;
const SLOT_ITEMS = 2;

// Fixed decoration spots per scene emoji (world units): kept near the edges, behind the action.
const DECOR_SPOTS: { x: number; y: number; s: number }[] = [
  { x: 14, y: 14, s: 10 },
  { x: 78, y: 26, s: 8 },
  { x: 50, y: 9, s: 6 },
];

interface Hud {
  score: number;
  lives: number;
  combo: number;
  sec: number;
  shield: boolean;
  slow: boolean;
  double: boolean;
}

export function Runner({ spec, seed, paused, reducedMotion, onFinish }: { spec: GameSpec; seed: number; paused: boolean; reducedMotion: boolean; onFinish: (r: RunResult) => void }) {
  const { theme } = useTheme();
  const stage = useStage();
  const scale = worldScale(stage.width - 4, stage.height - 4, W, H);
  const sim = useRef<Sim>(initSim(spec, seed));
  const input = useRef(newInput());
  const keys = useRef({ l: false, r: false, u: false, d: false });
  const slots = SLOT_ITEMS + sim.current.kinds.length * PER_KIND;
  const { buf, frame, push } = useFrameBuffer(slots);
  const { ref: fieldRef, ...field } = useFieldMap();
  const shake = useRef(0);
  const pulse = useRef(0);
  const ticks = useRef(0);
  const lastHud = useRef('');
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [mood, setMood] = useState<Mood>('happy');
  const [hud, setHud] = useState<Hud>({ score: 0, lives: spec.lives, combo: 0, sec: 0, shield: false, slow: false, double: false });
  const bar = useSharedValue(0);
  const scene = SCENE_INFO[spec.scene];
  const info = MECHANIC_INFO[spec.mechanic];

  const pack = () => {
    const s = sim.current;
    const h = s.hero;
    const blink = s.hurt > 0 && Math.floor(s.t * 14) % 2 === 0;
    const squash = !h.grounded ? 1.06 : 1;
    writeSprite(buf, SLOT_HERO, h.x, h.y, blink ? 0.82 : squash + pulse.current, s.hurt > 0 ? Math.sin(s.t * 38) * 0.22 : !h.grounded ? h.vy * 0.0015 : 0);
    if (s.shield > 0) writeSprite(buf, SLOT_SHIELD, h.x, h.y, 1 + Math.sin(s.t * 6) * 0.05, s.t);
    else hideSprite(buf, SLOT_SHIELD);
    pulse.current *= 0.86;
    const used = new Array<number>(s.kinds.length).fill(0);
    for (const e of s.ents) {
      if (!e.active || used[e.kind]! >= PER_KIND) continue;
      writeSprite(buf, SLOT_ITEMS + e.kind * PER_KIND + used[e.kind]!, e.x, e.y, e.s, e.rot);
      used[e.kind]!++;
    }
    for (let k = 0; k < s.kinds.length; k++) for (let j = used[k]!; j < PER_KIND; j++) hideSprite(buf, SLOT_ITEMS + k * PER_KIND + j);
    if (shake.current > 0.05) {
      buf[0] = Math.sin(ticks.current * 1.9) * shake.current;
      buf[1] = Math.cos(ticks.current * 2.3) * shake.current * 0.7;
      shake.current *= 0.85;
    } else {
      buf[0] = 0;
      buf[1] = 0;
    }
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const at = (x: number, y: number) => field.map(2 + x * scale, 2 + y * scale);

  useFixedLoop(started && !paused && !over, (dt) => {
    ticks.current++;
    const s = sim.current;
    const inp = input.current;
    inp.dx = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
    inp.dy = (keys.current.d ? 1 : 0) - (keys.current.u ? 1 : 0);
    stepSim(s, inp, dt);
    if (s.events.length) {
      for (const e of s.events) {
        switch (e.type) {
          case 'good': {
            const [x, y] = at(e.x, e.y);
            fx.play('pop', { pitch: 1 + Math.min(12, e.combo) * 0.045 });
            fx.haptic('light');
            juice.burst(x, y, { count: 7, speed: 190, spread: Math.PI * 2 });
            juice.popup(`+${e.points}`, x, y - 8, { color: s.double > 0 ? palette.bubblegum : palette.sunshine });
            pulse.current = 0.16;
            if (e.combo >= 3) juice.comboSet(e.combo);
            if (e.combo > 0 && e.combo % 10 === 0) {
              fx.play('star');
              juice.ring(x, y, palette.bubblegum, 150);
              juice.sparkle(x, y);
              setMood('love');
            }
            break;
          }
          case 'bad': {
            const [x, y] = at(e.x, e.y);
            fx.play('hit');
            fx.haptic('heavy');
            juice.comboReset();
            juice.flash(palette.danger, 0.2);
            juice.hitStop(90);
            juice.smoke(x, y);
            if (!reducedMotion) shake.current = 2.4;
            setMood(e.lives > 0 ? 'dizzy' : 'sad');
            break;
          }
          case 'shield': {
            const [x, y] = at(e.x, e.y);
            fx.play('bump');
            fx.haptic('medium');
            juice.ring(x, y, palette.sky, 130);
            juice.popup('¡Escudo!', x, y - 10, { color: palette.sky });
            break;
          }
          case 'power': {
            const [x, y] = at(e.x, e.y);
            fx.play('levelup');
            fx.haptic('success');
            juice.sparkle(x, y, [palette.sunshine, palette.cream, palette.mint]);
            juice.ring(x, y, palette.mint, 160);
            juice.popup(EFFECT_INFO[e.effect].title, x, y - 12, { color: palette.mint });
            setMood('wow');
            break;
          }
          case 'miss':
            juice.comboReset();
            break;
          case 'jump':
            fx.play('jump', { pitch: e.double ? 1.25 : 1 });
            if (e.double) juice.ring(...at(s.hero.x, s.hero.y + 6), palette.cream, 70);
            break;
          case 'land':
            juice.burst(...at(s.hero.x, GROUND_Y), { count: 4, speed: 90, angle: -Math.PI / 2, spread: 2.4, colors: [palette.cream], life: 0.35 });
            break;
          case 'over':
            if (e.won) {
              fx.win();
              juice.celebrate();
              setMood('love');
            } else {
              fx.play('lose', { volume: 0.7 });
              juice.slowMo(700, 0.3);
            }
            setOver(true);
            break;
        }
      }
      s.events.length = 0;
    }
    pack();
    const sec = Math.floor(s.t);
    const key = `${s.score}|${s.lives}|${s.combo}|${sec}|${s.shield > 0}|${s.slow > 0}|${s.double > 0}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud({ score: s.score, lives: s.lives, combo: s.combo, sec, shield: s.shield > 0, slow: s.slow > 0, double: s.double > 0 });
      bar.value = withTiming(progress(s), { duration: 220 });
    }
  });

  // moods fall back to happy
  useEffect(() => {
    if (mood === 'happy' || mood === 'sad') return;
    const t = setTimeout(() => setMood('happy'), 800);
    return () => clearTimeout(t);
  }, [mood]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(() => onFinish({ score: s.score, won: s.won, stars: starsOf(s, spec.lives), caught: s.caught, bestCombo: s.bestCombo, seconds: Math.round(s.t) }), s.won ? 1100 : 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const begin = () => {
    if (started) return;
    setStarted(true);
    fx.play('go');
  };

  useWebKeys(
    (code) => {
      const k = keys.current;
      if (LEFT_KEYS.includes(code)) k.l = true;
      else if (RIGHT_KEYS.includes(code)) k.r = true;
      else if (UP_KEYS.includes(code)) {
        k.u = true;
        if (spec.mechanic === 'salta') input.current.press = true;
      } else if (DOWN_KEYS.includes(code)) k.d = true;
      else if (code === 'Space' || code === 'Enter') {
        if (!started) begin();
        else if (spec.mechanic === 'salta') input.current.press = true;
      } else return false;
      return true;
    },
    (code) => {
      const k = keys.current;
      if (LEFT_KEYS.includes(code)) k.l = false;
      if (RIGHT_KEYS.includes(code)) k.r = false;
      if (UP_KEYS.includes(code)) k.u = false;
      if (DOWN_KEYS.includes(code)) k.d = false;
    },
  );

  const follows = spec.mechanic === 'atrapa' || spec.mechanic === 'esquiva';
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => {
      if (!scale) return;
      const inp = input.current;
      inp.press = true;
      inp.px = e.x / scale;
      inp.py = e.y / scale;
      if (follows) {
        inp.tx = inp.px;
        inp.ty = inp.py;
      }
    })
    .onUpdate((e) => {
      if (!scale || !follows) return;
      input.current.tx = e.x / scale;
      input.current.ty = e.y / scale;
    })
    .onFinalize(() => {
      input.current.tx = null;
      input.current.ty = null;
    });

  const px = (u: number) => u * scale;
  const barStyle = useAnimatedStyle(() => ({ width: `${bar.value * 100}%` }));
  const s = sim.current;
  const goal = spec.goal;
  const left = goal.type === 'tiempo' ? Math.max(0, goal.value - hud.sec) : 0;

  return (
    <View style={{ flex: 1, gap: 6, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={goal.type === 'puntos' ? `${fmt(hud.score)} / ${fmt(goal.value)}` : fmt(hud.score)} icon={spec.good[0]?.emoji ?? '⭐'} color={palette.sunshine} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        {goal.type === 'tiempo' && <StatPill label="Tiempo" value={formatClock(left)} icon="⏱️" color={left <= 5 ? palette.bubblegum : undefined} />}
        {hud.combo >= 3 && <StatPill label="Combo" value={`x${hud.combo}`} icon="🔥" color={palette.bubblegum} />}
      </HudRow>
      {/* goal bar + active power-ups: one fixed-height row so the field never jumps */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 22 }}>
        {goal.type !== 'libre' ? (
          <View accessibilityRole="progressbar" accessibilityLabel={goalLabel(spec)} style={{ flex: 1, height: 12, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden' }}>
            <Animated.View style={[{ height: '100%', backgroundColor: palette.mint }, barStyle]} />
          </View>
        ) : (
          <Text variant="tiny" muted style={{ flex: 1 }} numberOfLines={1}>
            {goalLabel(spec)}
          </Text>
        )}
        {hud.shield && <Text style={{ fontSize: 15, lineHeight: 20 }}>🛡️</Text>}
        {hud.slow && <Text style={{ fontSize: 15, lineHeight: 20 }}>🐢</Text>}
        {hud.double && (
          <Text variant="tiny" color={theme.colors.text}>
            ×2
          </Text>
        )}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View>
            <GestureDetector gesture={pan}>
              <View ref={fieldRef} collapsable={false} onLayout={field.onLayout} accessible accessibilityLabel={`Zona de juego. ${info.verb}`}>
                <PlayField W={W} H={H} scale={scale} frame={frame} bg={scene.bg}>
                  {DECOR_SPOTS.map((d, i) => (
                    <Text key={i} style={{ position: 'absolute', left: px(d.x - d.s / 2), top: px(d.y - d.s / 2), fontSize: px(d.s * 0.8), lineHeight: px(d.s), opacity: 0.75 }}>
                      {scene.decor[i % scene.decor.length]}
                    </Text>
                  ))}
                  {(spec.mechanic === 'salta' || spec.mechanic === 'atrapa') && (
                    <View style={{ position: 'absolute', left: -4, right: -4, top: px(spec.mechanic === 'salta' ? GROUND_Y + 1 : H - 8), bottom: -4, backgroundColor: scene.ground, borderTopWidth: 2, borderColor: palette.ink }} />
                  )}
                  {spec.mechanic === 'toca' && <View style={{ position: 'absolute', left: -4, right: -4, top: px(H - 22), bottom: -4, backgroundColor: scene.ground, borderTopWidth: 2, borderColor: palette.ink }} />}
                  {s.kinds.map((k, ki) =>
                    Array.from({ length: PER_KIND }, (_, j) => (
                      <Sprite key={`${ki}-${j}`} frame={frame} slot={SLOT_ITEMS + ki * PER_KIND + j} size={ITEM} scale={scale}>
                        {k.cls === 'power' && <View style={{ position: 'absolute', width: px(ITEM), height: px(ITEM), borderRadius: px(ITEM / 2), borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }} />}
                        <Text style={{ fontSize: px(ITEM * (k.cls === 'power' ? 0.56 : 0.74)), lineHeight: px(ITEM * 0.96) }}>{k.emoji}</Text>
                      </Sprite>
                    )),
                  )}
                  <Sprite frame={frame} slot={SLOT_SHIELD} size={HERO + 6} scale={scale} style={{ borderRadius: px(HERO), borderWidth: 3, borderColor: palette.sky, borderStyle: 'dashed', backgroundColor: 'rgba(77,168,255,0.18)' }} />
                  <Sprite frame={frame} slot={SLOT_HERO} size={HERO} scale={scale}>
                    {spec.hero.kind === 'bicho' ? (
                      <Critter size={px(HERO)} look={{ body: 'round', color: colorOf(spec.hero.color), ears: 'cat', pattern: 'belly', accent: palette.cream }} mood={mood} shadow={false} />
                    ) : (
                      <Text style={{ fontSize: px(HERO * 0.76), lineHeight: px(HERO * 0.98) }}>{spec.hero.emoji}</Text>
                    )}
                  </Sprite>
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji={spec.emoji} title={spec.title} hint={`${spec.messages.start} ${info.verb}. ${goalLabel(spec)}.`} onStart={begin} />}
          </View>
        )}
      </View>
    </View>
  );
}
