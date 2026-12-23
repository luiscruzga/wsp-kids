import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { Button, Text, TextField } from '@/components/ui';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, LOOKS, type CritterLook, type Mood } from '../../characters';
import { JuicyPressable, useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, formatClock, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage } from '../atrapa/ui';
import { avgHappiness, CLEAN, care, DAY_SECONDS, FOOD, happiness, initPet, NEEDS, PLAY, petScore, petStars, stepPet, toggleSleep, type PetEvent, type PetState } from './logic';

const KEY = 'arcade/mochi';
const COLORS = [palette.bubblegum, palette.sky, palette.mint, palette.sunshine, palette.grape, palette.lime];
const FOODS = ['🍎', '🥕', '🍙', '🍌'];
const TICK = 0.2;

type Tool = 'none' | 'bath' | 'play';

interface MochiPrefs {
  name: string;
  color: string;
}

function NeedBar({ value, emoji, label, wish }: { value: number; emoji: string; label: string; wish: boolean }) {
  const { theme } = useTheme();
  const color = value > 60 ? palette.mint : value > 30 ? palette.sunshine : palette.danger;
  return (
    <View accessible accessibilityLabel={`${label}: ${Math.round(value)} de 100`} style={{ flex: 1, minWidth: 68, gap: 2, alignItems: 'center' }}>
      <Text style={{ fontSize: 18, lineHeight: 22 }}>{emoji}</Text>
      <View style={{ width: '100%', height: 12, borderRadius: 6, borderWidth: 2, borderColor: wish ? palette.tangerine : theme.colors.border, backgroundColor: theme.colors.surface, overflow: 'hidden' }}>
        <View style={{ width: `${value}%`, height: '100%', backgroundColor: color }} />
      </View>
    </View>
  );
}

function Ball({ size, onHit }: { size: number; onHit: () => void }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const hop = useSharedValue(0);
  useEffect(() => {
    hop.set(withRepeat(withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }), -1, true));
    return () => cancelAnimation(hop);
  }, [hop]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value - hop.value * 28 }] }));
  return (
    <Animated.View entering={ZoomIn.springify()} exiting={FadeOut} style={[{ position: 'absolute', left: '50%', top: '18%', marginLeft: -size / 2 }, style]}>
      <JuicyPressable
        label="Pelota"
        sound={false}
        r={size / 2}
        bg={palette.sunshine}
        style={{ width: size, height: size }}
        onPress={() => {
          x.set(withSpring((Math.random() - 0.5) * size * 3, { damping: 9, stiffness: 200, mass: 1 }));
          y.set(withSpring((Math.random() - 0.3) * size * 1.2, { damping: 9, stiffness: 200, mass: 1 }));
          onHit();
        }}
      >
        <Text style={{ fontSize: size * 0.6, lineHeight: size * 0.72 }}>⚽</Text>
      </JuicyPressable>
    </Animated.View>
  );
}

function MascotaGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const stage = useStage();
  const [s, setS] = useState<PetState>(() => initPet(setup.seed, setup.difficulty));
  const ref = useRef(s);
  const [phase, setPhase] = useState<'setup' | 'play'>('setup');
  const [pet, setPet] = useState<MochiPrefs>({ name: 'Mochi', color: palette.bubblegum });
  const [tool, setTool] = useState<Tool>('none');
  const [plays, setPlays] = useState(0);
  const [reaction, setReaction] = useState<{ mood: Mood; until: number } | null>(null);
  const [, setNow] = useState(0);
  const emitter = useEmitter();
  const j = useJuicy({ idle: 'breathe', reducedMotion });
  const dim = useSharedValue(0);
  const rub = useRef({ dist: 0, lastX: 0, lastY: 0, lastFx: 0, lastSnd: 0 });
  const finished = useRef(false);
  const { ref: petAnchorRef, ...petAnchor } = useAnchor();
  const petAt = petAnchor.at;

  useEffect(() => {
    prefs
      .get(KEY)
      .then((raw) => {
        if (raw) setPet((p) => ({ ...p, ...(JSON.parse(raw) as Partial<MochiPrefs>) }));
      })
      .catch(() => {});
  }, []);

  const commit = (next: PetState) => {
    ref.current = next;
    setS(next);
  };

  const react = (mood: Mood, ms = 1100) => setReaction({ mood, until: Date.now() + ms });

  const handle = (events: PetEvent[]) => {
    for (const e of events) {
      if (e.type === 'wish') {
        fx.play('boing', { volume: 0.6 });
        petAt((x, y, _w, h) => juice.popup(`¡Quiero ${NEEDS[e.need].emoji}!`, x, y - h * 0.45, { color: palette.tangerine }));
      } else if (e.type === 'wishDone') {
        fx.play('levelup');
        fx.haptic('success');
        juice.banner('¡Deseo cumplido! +60', { emoji: '💖', color: palette.bubblegum });
        petAt((x, y) => juice.burst(x, y, { kind: 'star', count: 10, colors: [palette.bubblegum, palette.sunshine], speed: 320 }));
        react('love', 1600);
      } else if (e.type === 'wishMissed') {
        fx.play('lose', { volume: 0.4 });
        react('sad');
      } else if (e.type === 'low') {
        fx.play('buzz', { volume: 0.35 });
      }
    }
  };

  useEffect(() => {
    if (phase !== 'play' || paused || s.over) return;
    const h = setInterval(() => {
      const { state, events } = stepPet(ref.current, TICK);
      handle(events);
      commit(state);
      setNow(Date.now());
    }, TICK * 1000);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused, s.over]);

  useEffect(() => {
    dim.set(withTiming(s.sleeping ? 0.55 : 0, { duration: 500 }));
  }, [s.sleeping, dim]);

  useEffect(() => {
    if (!s.over || finished.current) return;
    finished.current = true;
    const stars = petStars(s);
    const avg = Math.round(avgHappiness(s));
    const t = setTimeout(
      () =>
        onFinish({
          score: petScore(s),
          won: stars > 0,
          stars,
          summary: `${pet.name} estuvo ${avg}% feliz hoy · ${fmt(s.wishesDone)} ${s.wishesDone === 1 ? 'deseo cumplido' : 'deseos cumplidos'}`,
        }),
      1200,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.over]);

  const canAct = phase === 'play' && !paused && !s.over;
  const petSize = Math.max(120, Math.min(stage.width * 0.55, (stage.height || 400) * 0.38, 240));

  const doCare = (need: number, amount: number) => {
    const { state, events } = care(ref.current, need, amount);
    if (state === ref.current) return false;
    handle(events);
    commit(state);
    return true;
  };

  const feed = (food: string) => {
    if (!canAct) return;
    if (ref.current.sleeping) return void fx.play('buzz', { volume: 0.4 });
    if (ref.current.needs[FOOD] >= 98) {
      petAt((x, y, _w, h) => juice.popup('¡Estoy lleno! 🤭', x, y - h * 0.4, { color: palette.sky }));
      j.wobble();
      return;
    }
    doCare(FOOD, 22);
    fx.play('chomp');
    setTimeout(() => fx.play('chomp', { pitch: 1.15 }), 160);
    fx.haptic('light');
    j.squash(0.22);
    petAt((x, y) => {
      juice.popup(food, x, y);
      juice.burst(x, y, { count: 8, colors: [palette.bubblegum, palette.danger], speed: 200, gravity: -120 });
    });
    react('love');
  };

  const hitBall = () => {
    if (!canAct) return;
    doCare(PLAY, 12);
    fx.play('boing', { pitch: 1 + Math.random() * 0.3 });
    fx.haptic('light');
    j.jump(30);
    petAt((x, y, _w, h) => juice.sparkle(x, y - h * 0.3, [palette.sunshine]));
    react('silly', 800);
    const n = plays + 1;
    setPlays(n);
    if (n >= 6) {
      setTool('none');
      setPlays(0);
      petAt((x, y, _w, h) => juice.popup('¡Qué divertido!', x, y - h * 0.4, { big: true }));
    }
  };

  const sleep = () => {
    if (!canAct) return;
    const { state, events } = toggleSleep(ref.current);
    setTool('none');
    handle(events);
    commit(state);
    fx.play(state.sleeping ? 'drop' : 'go', { volume: 0.7 });
    if (!state.sleeping) j.stretch();
  };

  const bathPan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      rub.current.lastX = e.x;
      rub.current.lastY = e.y;
    },
    onUpdate: (e) => {
      if (!canAct || tool !== 'bath') return;
      const r = rub.current;
      const d = Math.hypot(e.x - r.lastX, e.y - r.lastY);
      r.lastX = e.x;
      r.lastY = e.y;
      r.dist += d;
      const now = Date.now();
      if (now - r.lastFx > 70) {
        r.lastFx = now;
        emitter.burst(e.x, e.y, { count: 3, colors: [palette.cream, palette.sky, palette.paper], speed: 70, gravity: -90, size: 12, life: 0.9 });
      }
      if (now - r.lastSnd > 380) {
        r.lastSnd = now;
        fx.play('splash', { volume: 0.4, pitch: 0.9 + Math.random() * 0.3 });
      }
      if (r.dist > 30) {
        const pts = Math.floor(r.dist / 30) * 2;
        r.dist %= 30;
        doCare(CLEAN, pts);
        if (ref.current.needs[CLEAN] >= 100) {
          setTool('none');
          fx.play('sparkle');
          petAt((x, y, _w, h) => {
            juice.sparkle(x, y, [palette.sky, palette.cream]);
            juice.popup('¡Limpiecito! ✨', x, y - h * 0.4, { big: true, color: palette.sky });
          });
          react('love');
        } else react('happy', 400);
      }
    },
  });

  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  const now = Date.now();
  const low = s.needs.some((v) => v < 25);
  const mood: Mood = s.sleeping ? 'sleepy' : reaction && reaction.until > now ? reaction.mood : low ? 'sad' : happiness(s) > 70 ? 'happy' : 'brave';
  const look: CritterLook = { ...LOOKS.mochi, color: pet.color };

  if (phase === 'setup') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Animated.View entering={ZoomIn.springify().damping(14).stiffness(220).mass(1)} style={{ width: '100%', maxWidth: 380, gap: 12, padding: 18, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, boxShadow: `5px 5px 0px ${theme.colors.shadow}`, alignItems: 'center' }}>
          <Animated.View style={j.style}>
            <Critter look={look} size={130} mood="happy" />
          </Animated.View>
          <Text variant="h2" center>
            ¡Cuida a tu mascota!
          </Text>
          <TextField label="¿Cómo se llama?" type="name" value={pet.name} maxLength={14} onChangeText={(name) => setPet((p) => ({ ...p, name }))} containerStyle={{ alignSelf: 'stretch' }} />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {COLORS.map((c) => (
              <JuicyPressable
                key={c}
                label={`Color ${COLORS.indexOf(c) + 1}`}
                bg={c}
                r={20}
                style={{ width: 40, height: 40, borderWidth: pet.color === c ? 4 : 2 }}
                onPress={() => {
                  setPet((p) => ({ ...p, color: c }));
                  j.pop();
                }}
              >
                {pet.color === c ? <Text variant="bodyBold" color={palette.ink}>✓</Text> : null}
              </JuicyPressable>
            ))}
          </View>
          <Text variant="small" muted center>
            Dale comida, báñala, juega con ella y hazla dormir. ¡Cumple sus deseos para ganar puntos extra!
          </Text>
          <Button
            label="¡Empezar el día!"
            size="lg"
            full
            onPress={() => {
              const p = { name: pet.name.trim() || 'Mochi', color: pet.color };
              setPet(p);
              prefs.set(KEY, JSON.stringify(p)).catch(() => {});
              fx.play('go');
              setPhase('play');
            }}
          />
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <HudRow>
        <StatPill icon="⏱" label="Día" value={formatClock(DAY_SECONDS - s.t)} />
        <StatPill icon="💖" label="Puntos" value={fmt(petScore(s))} color={palette.bubblegum} />
        <StatPill icon="😊" label="Feliz" value={`${Math.round(happiness(s))}%`} color={palette.sunshine} />
      </HudRow>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
        {NEEDS.map((n, i) => (
          <NeedBar key={n.key} value={s.needs[i]} emoji={n.emoji} label={n.label} wish={s.wish === i} />
        ))}
      </View>

      <View style={{ flex: 1, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, overflow: 'hidden', boxShadow: `4px 4px 0px ${theme.colors.shadow}` }} onLayout={stage.onLayout}>
        {/* room */}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '30%', backgroundColor: palette.sand, borderTopWidth: 2, borderColor: palette.ink }} />
        <Text style={{ position: 'absolute', left: 14, top: 10, fontSize: 30 }}>🪟</Text>
        <Text style={{ position: 'absolute', right: 14, top: 14, fontSize: 26 }}>🪴</Text>

        <GestureDetector gesture={bathPan}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={tool === 'bath' ? `Frota a ${pet.name} para bañarla` : pet.name}>
            {s.wish >= 0 && !s.sleeping && (
              <Animated.View key={s.wish} entering={ZoomIn.springify().damping(9).stiffness(220).mass(1)} style={{ marginBottom: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper, boxShadow: `3px 3px 0px ${palette.ink}`, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 24, lineHeight: 30 }}>{NEEDS[s.wish].emoji}</Text>
                <Text variant="bodyBold" color={palette.ink}>
                  {Math.ceil(s.wishLeft)}
                </Text>
              </Animated.View>
            )}
            <Animated.View ref={petAnchorRef} collapsable={false} style={j.style}>
              <Critter look={look} size={petSize} mood={mood} />
            </Animated.View>
            <Text variant="h3" center>
              {pet.name}
            </Text>
            {tool === 'bath' && (
              <Animated.View entering={FadeIn} style={{ marginTop: 4 }}>
                <Text variant="bodyBold" center>
                  🧽 ¡Frota con el dedo!
                </Text>
              </Animated.View>
            )}
          </View>
        </GestureDetector>
        {tool === 'play' && <Ball size={58} onHit={hitBall} />}
        <ParticleLayer emitter={emitter} disabled={reducedMotion} />
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', inset: 0, backgroundColor: palette.night, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 30 }, dimStyle]}>
          <Text style={{ fontSize: 40 }}>🌙 💤</Text>
        </Animated.View>
        {s.over && <FieldMessage emoji="🌙" text="¡Fin del día!" />}
      </View>

      {/* actions */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {FOODS.map((f) => (
          <JuicyPressable key={f} label={`Dar ${f}`} onPress={() => feed(f)} disabled={s.sleeping} sound={false} style={{ width: 52, height: 52 }}>
            <Text style={{ fontSize: 28, lineHeight: 34 }}>{f}</Text>
          </JuicyPressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        <JuicyPressable label="Jugar a la pelota" bg={tool === 'play' ? palette.sunshine : undefined} disabled={s.sleeping} onPress={() => canAct && setTool(tool === 'play' ? 'none' : 'play')} style={{ paddingHorizontal: 12, height: 48 }}>
          <Text variant="bodyBold">⚽ Jugar</Text>
        </JuicyPressable>
        <JuicyPressable label="Bañar" bg={tool === 'bath' ? palette.sky : undefined} disabled={s.sleeping} onPress={() => canAct && setTool(tool === 'bath' ? 'none' : 'bath')} style={{ paddingHorizontal: 12, height: 48 }}>
          <Text variant="bodyBold">🛁 Bañar</Text>
        </JuicyPressable>
        <JuicyPressable label={s.sleeping ? 'Despertar' : 'Dormir'} bg={s.sleeping ? palette.grape : undefined} onPress={sleep} style={{ paddingHorizontal: 12, height: 48 }}>
          <Text variant="bodyBold" color={s.sleeping ? palette.cream : undefined}>
            {s.sleeping ? '☀️ Despertar' : '💤 Dormir'}
          </Text>
        </JuicyPressable>
      </View>
    </View>
  );
}

function MascotaThumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <Animated.View style={j.style}>
      <Critter look={LOOKS.mochi} size={size} mood="love" />
    </Animated.View>
  );
}

export const def: GameDef = {
  id: 'mascota',
  title: 'Mi Mascota Mochi',
  tagline: 'Dale cariño, comida y baños',
  emoji: '🐾',
  color: palette.bubblegum,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: MascotaThumb,
  rules: [
    'Ponle nombre y color a tu mascota.',
    'Mira sus barritas: comida 🍎, juego ⚽, baño 🛁 y sueño 💤. ¡Se van gastando!',
    'Toca una comida para darle, juega a la pelota, frótala con el dedo para bañarla y hazla dormir.',
    'Cuando aparece un globito con un deseo, cúmplelo rápido para ganar puntos extra.',
    'El día dura 3 minutos. ¡Mientras más feliz esté, más puntos ganas!',
  ],
  component: MascotaGame,
};

