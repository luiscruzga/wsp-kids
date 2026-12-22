import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Pandi, type Mood } from '../../characters';
import { useFixedLoop, Sprite, writeSprite, hideSprite, BUFFER_HEADER, SPRITE_STRIDE } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, PlayField, StartOverlay, starsFor, UP_KEYS, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { finalScore, GROUND, H, initRun, jump, OBS_SIZE, PANDI_H, PANDI_X, stepRun, W } from './logic';

const PER_OBS = 3;
const SLOT_PANDI = 0;
const SLOT_SCROLL = 1;
const SLOT_OBS = 2;
const SLOT_LEAF = SLOT_OBS + 3 * PER_OBS;
const LEAVES = 7;
const SLOT_COIN = SLOT_LEAF + LEAVES;
const COINS = 4;
const SLOTS = SLOT_COIN + COINS;

/** Hills/ground strips that scroll with the distance stored in the scroll slot. */
function Strip({ frame, scale, factor, children, height, bottom }: { frame: SharedValue<number[]>; scale: number; factor: number; children: ReactNode; height: number; bottom: number }) {
  const style = useAnimatedStyle(() => {
    const dist = frame.value[BUFFER_HEADER + SLOT_SCROLL * SPRITE_STRIDE] ?? 0;
    const off = (dist * factor) % W;
    return { transform: [{ translateX: -off * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: bottom * scale, width: W * 2 * scale, height: height * scale, flexDirection: 'row' }, style]}>
      <View style={{ width: W * scale, height: height * scale }}>{children}</View>
      <View style={{ width: W * scale, height: height * scale }}>{children}</View>
    </Animated.View>
  );
}

function Hills({ scale, color, h }: { scale: number; color: string; h: number }) {
  const px = (u: number) => u * scale;
  return (
    <>
      {[0, 40, 85, 125].map((x, i) => (
        <View key={i} style={{ position: 'absolute', left: px(x - 10), bottom: 0, width: px(50 + (i % 2) * 12), height: px(h - (i % 2) * 6), borderTopLeftRadius: px(40), borderTopRightRadius: px(40), backgroundColor: color, borderWidth: 2, borderBottomWidth: 0, borderColor: palette.ink }} />
      ))}
    </>
  );
}

function Stump({ px }: { px: (u: number) => number }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: px(3), height: px(3), backgroundColor: palette.lime, borderWidth: 1.5, borderColor: palette.ink, borderRadius: px(2), marginBottom: -px(0.5), marginLeft: px(4) }} />
      <View style={{ width: px(OBS_SIZE[0].w), height: px(OBS_SIZE[0].h - 2), backgroundColor: palette.mint, borderWidth: 2, borderColor: palette.ink, borderRadius: px(1.5) }}>
        <View style={{ height: 2, backgroundColor: palette.ink, marginTop: px(4) }} />
        <View style={{ height: 2, backgroundColor: palette.ink, marginTop: px(3) }} />
      </View>
    </View>
  );
}

function Rock({ px }: { px: (u: number) => number }) {
  return <View style={{ width: px(OBS_SIZE[1].w), height: px(OBS_SIZE[1].h), backgroundColor: '#B8B2C8', borderWidth: 2, borderColor: palette.ink, borderTopLeftRadius: px(6), borderTopRightRadius: px(4), borderBottomLeftRadius: px(1), borderBottomRightRadius: px(1) }} />;
}

/** Original bird: a round plum ball with wings. */
function Bird({ px }: { px: (u: number) => number }) {
  return (
    <View style={{ width: px(10), height: px(7), alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', top: -px(2), left: px(2), width: px(5), height: px(3), backgroundColor: palette.bubblegum, borderWidth: 1.5, borderColor: palette.ink, borderRadius: px(2), transform: [{ rotate: '-25deg' }] }} />
      <View style={{ width: px(8), height: px(6.5), borderRadius: px(4), backgroundColor: palette.grape, borderWidth: 2, borderColor: palette.ink }}>
        <View style={{ position: 'absolute', left: px(1.2), top: px(1.5), width: px(1.4), height: px(1.6), borderRadius: px(1), backgroundColor: palette.cream }} />
      </View>
      <View style={{ position: 'absolute', left: -px(1), top: px(2.5), width: 0, height: 0, borderTopWidth: px(1.2), borderBottomWidth: px(1.2), borderRightWidth: px(2.2), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: palette.sunshine }} />
    </View>
  );
}

function PandiSaltaGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const px = (u: number) => u * scale;
  const [init] = useState(() => initRun(setup.seed, setup.difficulty));
  const sim = useRef(init);
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const body = useJuicy({ reducedMotion });
  const ticks = useRef(0);
  const crash = useRef({ t: 0, y: 0, vy: 0, rot: 0 });
  const lastHud = useRef('');
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [over, setOver] = useState(false);
  const [mood, setMood] = useState<Mood>('happy');
  const [hud, setHud] = useState({ score: 0, lives: init.lives, level: 1 });

  const pack = () => {
    const s = sim.current;
    if (s.over) {
      writeSprite(buf, SLOT_PANDI, PANDI_X, crash.current.y - PANDI_H / 2 - 2, 1, crash.current.rot);
    } else {
      const blink = s.invuln > 0 && Math.floor(s.t * 12) % 2 === 0;
      const tilt = s.onGround ? 0 : Math.max(-0.35, Math.min(0.35, s.vy / 500));
      if (blink) hideSprite(buf, SLOT_PANDI);
      else writeSprite(buf, SLOT_PANDI, PANDI_X, s.y - PANDI_H / 2 - 2, 1, tilt);
    }
    writeSprite(buf, SLOT_SCROLL, s.dist, 0, 0);
    const used = [0, 0, 0];
    for (const o of s.obstacles) {
      if (!o.active || used[o.kind] >= PER_OBS) continue;
      const sz = OBS_SIZE[o.kind];
      const bob = o.kind === 2 ? Math.sin(o.phase) * 1.5 : 0;
      writeSprite(buf, SLOT_OBS + o.kind * PER_OBS + used[o.kind], o.x, o.y - sz.h / 2 + bob, 1, o.kind === 2 ? Math.sin(o.phase) * 0.15 : 0);
      used[o.kind]++;
    }
    for (let k = 0; k < 3; k++) for (let j = used[k]; j < PER_OBS; j++) hideSprite(buf, SLOT_OBS + k * PER_OBS + j);
    let leaf = 0;
    let coin = 0;
    for (const p of s.pickups) {
      if (!p.active) continue;
      const spin = Math.sin(s.t * 6 + p.x * 0.2);
      if (p.kind === 0 && leaf < LEAVES) writeSprite(buf, SLOT_LEAF + leaf++, p.x, p.y, 1, spin * 0.3);
      else if (p.kind === 1 && coin < COINS) writeSprite(buf, SLOT_COIN + coin++, p.x, p.y, 0.85 + Math.abs(spin) * 0.2);
    }
    while (leaf < LEAVES) { hideSprite(buf, SLOT_LEAF + leaf); leaf += 1; }
    while (coin < COINS) { hideSprite(buf, SLOT_COIN + coin); coin += 1; }
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const layer = (x: number, y: number) => field.toLayer(px(x), px(y));

  const doJump = () => {
    if (!started) {
      setStarted(true);
      fx.play('go');
      return;
    }
    if (paused || sim.current.over) return;
    jump(sim.current);
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    ticks.current += 1;
    if (s.over) {
      // final moment: Pandi tumbles while the world slows down (juice.slowMo scales dt)
      const c = crash.current;
      c.t += dt;
      c.vy += 300 * dt;
      c.y = Math.min(GROUND + 4, c.y + c.vy * dt);
      c.rot += dt * 8;
      s.dist += s.speed * Math.max(0, 1 - c.t * 1.2) * dt;
      pack();
      return;
    }
    stepRun(s, dt);
    if (!s.onGround && ticks.current % 3 === 0) emitter.trail(px(PANDI_X - 4), px(s.y - 6), palette.cream, px(2.4));
    if (s.events.length) {
      for (const e of s.events) {
        switch (e.type) {
          case 'jump':
            fx.play('jump');
            body.stretch();
            emitter.burst(px(PANDI_X), px(GROUND), { count: 6, colors: [palette.cream], speed: px(30), gravity: 0, size: px(2.5), angle: Math.PI, spread: 1.2, life: 0.35 });
            break;
          case 'djump':
            fx.play('jump', { pitch: 1.35 });
            body.stretch(0.3);
            emitter.ring(px(PANDI_X), px(e.y - 6), palette.sky, px(16));
            break;
          case 'land':
            body.squash();
            emitter.burst(px(PANDI_X), px(GROUND), { count: 6, colors: [palette.cream], speed: px(35), gravity: 0, size: px(2.5), angle: -Math.PI / 2, spread: 2.6, life: 0.3 });
            break;
          case 'leaf':
          case 'coin': {
            const gold = e.type === 'coin';
            fx.play(gold ? 'coin' : 'pop', { pitch: 1 + Math.min(0.5, juice.combo * 0.04) });
            emitter.sparkle(px(e.x), px(e.y), gold ? [palette.sunshine, palette.tangerine] : [palette.mint, palette.lime]);
            const n = juice.comboHit();
            const p = layer(e.x, e.y);
            juice.popup(`+${e.value}`, p.x, p.y, { color: gold ? palette.sunshine : palette.lime, big: gold });
            if (n > 0 && n % 10 === 0) {
              juice.banner(`¡COMBO x${n}!`, { emoji: '🍃' });
              fx.play('levelup');
            }
            break;
          }
          case 'hit': {
            fx.play('hit');
            fx.haptic('heavy');
            juice.shake(10);
            juice.flash(palette.danger, 0.22);
            juice.hitStop(120);
            juice.comboReset();
            body.hit(-1);
            emitter.burst(px(e.x), px(e.y), { count: 12, colors: [palette.mint, palette.cream, palette.ink], speed: px(60), gravity: px(140), size: px(2.4) });
            setMood('dizzy');
            setTimeout(() => setMood('happy'), 900);
            break;
          }
          case 'over': {
            crash.current = { t: 0, y: s.y, vy: -120, rot: 0 };
            juice.slowMo(1100, 0.3);
            fx.play('lose');
            setMood('dizzy');
            setEnding(true);
            break;
          }
          case 'speedup':
            juice.banner(`¡Más rápido! 🚀`, { color: palette.sky });
            fx.play('levelup');
            break;
        }
      }
      s.events.length = 0;
    }
    pack();
    const key = `${finalScore(s)}|${s.lives}|${s.level}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud({ score: finalScore(s), lives: s.lives, level: s.level });
    }
  });

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => setOver(true), 1300);
    return () => clearTimeout(t);
  }, [ending]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const score = finalScore(s);
    const t = setTimeout(
      () =>
        onFinish({
          score,
          won: score > 0,
          stars: starsFor(score, 150, 450, 1000),
          summary: `Corriste ${fmt(Math.floor(s.dist / 10))} metros y juntaste ${fmt(s.picks)} ${s.picks === 1 ? 'premio' : 'premios'}`,
        }),
      700,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useWebKeys((code) => {
    if (code === 'Space' || UP_KEYS.includes(code)) {
      doJump();
      return true;
    }
    return false;
  });

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🍃" color={palette.sunshine} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        <StatPill label="Nivel" value={hud.level} icon="🚀" />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout}>
            <Pressable onPressIn={doJump} accessibilityRole="button" accessibilityLabel="Toca para saltar">
              <PlayField W={W} H={H} scale={scale} frame={frame} bg={palette.sky}>
                <View style={{ position: 'absolute', left: px(118), top: px(8), width: px(14), height: px(14), borderRadius: px(7), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />
                <Strip frame={frame} scale={scale} factor={0.15} height={30} bottom={H - GROUND + 6}>
                  <Hills scale={scale} color={palette.grape} h={26} />
                </Strip>
                <Strip frame={frame} scale={scale} factor={0.4} height={22} bottom={H - GROUND}>
                  <Hills scale={scale} color={palette.mint} h={18} />
                </Strip>
                <View style={{ position: 'absolute', left: 0, right: 0, top: px(GROUND), bottom: 0, backgroundColor: palette.lime, borderTopWidth: 2, borderColor: palette.ink }} />
                <Strip frame={frame} scale={scale} factor={1} height={H - GROUND - 3} bottom={0}>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <View key={i} style={{ position: 'absolute', left: px(i * 20 + 4), top: px(4), width: px(7), height: px(2), borderRadius: px(1), backgroundColor: palette.ink, opacity: 0.25 }} />
                  ))}
                </Strip>
                {Array.from({ length: PER_OBS }, (_, i) => (
                  <Sprite key={`s${i}`} frame={frame} slot={SLOT_OBS + i} size={14} scale={scale}>
                    <Stump px={px} />
                  </Sprite>
                ))}
                {Array.from({ length: PER_OBS }, (_, i) => (
                  <Sprite key={`r${i}`} frame={frame} slot={SLOT_OBS + PER_OBS + i} size={12} scale={scale}>
                    <Rock px={px} />
                  </Sprite>
                ))}
                {Array.from({ length: PER_OBS }, (_, i) => (
                  <Sprite key={`b${i}`} frame={frame} slot={SLOT_OBS + 2 * PER_OBS + i} size={12} scale={scale}>
                    <Bird px={px} />
                  </Sprite>
                ))}
                {Array.from({ length: LEAVES }, (_, i) => (
                  <Sprite key={`l${i}`} frame={frame} slot={SLOT_LEAF + i} size={7} scale={scale}>
                    <Text style={{ fontSize: px(5.5), lineHeight: px(7) }}>🍃</Text>
                  </Sprite>
                ))}
                {Array.from({ length: COINS }, (_, i) => (
                  <Sprite key={`c${i}`} frame={frame} slot={SLOT_COIN + i} size={7} scale={scale}>
                    <View style={{ width: px(5.5), height: px(5.5), borderRadius: px(3), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: px(1.2), height: px(2.6), backgroundColor: palette.tangerine, borderRadius: 1 }} />
                    </View>
                  </Sprite>
                ))}
                <Sprite frame={frame} slot={SLOT_PANDI} size={20} scale={scale}>
                  <Animated.View style={body.style}>
                    <Pandi size={px(19)} mood={mood} />
                  </Animated.View>
                </Sprite>
                <ParticleLayer emitter={emitter} />
              </PlayField>
            </Pressable>
            {!started && <StartOverlay emoji="🐼" title="Pandi Salta" hint="Toca para saltar (o Espacio). ¡Toca otra vez en el aire para un doble salto! Cuidado con los pajaritos." onStart={doJump} />}
            {over && <FieldMessage emoji="💫" text="¡Uy, Pandi se mareó!" />}
          </View>
        )}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <Pandi size={size} mood="happy" />
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'pandi-salta',
  title: 'Pandi Salta',
  tagline: 'Corre, salta y junta hojitas con Pandi',
  emoji: '🐼',
  color: palette.mint,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Pandi corre solito. Toca la pantalla (o Espacio) para saltar.',
    'Si tocas otra vez en el aire, ¡hace un doble salto!',
    'Salta los troncos de bambú y las piedras. Los pajaritos vuelan alto: no saltes justo cuando pasan.',
    'Junta hojitas 🍃 (10) y monedas 🪙 (25). Si juntas muchas seguidas haces combo.',
    'En Fácil tienes 3 vidas y todo va más lento. ¡Cada vez corre más rápido!',
  ],
  component: PandiSaltaGame,
};
