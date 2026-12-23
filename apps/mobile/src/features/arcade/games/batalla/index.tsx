/**
 * "Batalla de Bichos" board: destructible SVG terrain, a camera that follows the action, drag-to-aim,
 * speech bubbles (+ funny voices) and playback of each shot's animation script (`state.show`).
 * The same board runs offline and in calls (TurnBoardProps only).
 *
 * Split for performance: `Board` (HUD, weapons, buttons) only re-renders when the state or the aim
 * changes; the time-driven stage lives in `Arena` (arena.tsx) and `TurnClock`.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { juice } from '../../fx/juice';
import type { GameDef, PlayerProfile } from '../../types';
import { useStage } from '../../ui/kit';
import { ThumbBob } from '../char-common';
import {
  BR,
  game,
  groundAt,
  H,
  IDLE_MS,
  launch,
  MAP_IDS,
  muzzle,
  MAPS,
  MAX_HP,
  objAt,
  RETREAT_MS,
  RETREAT_STAMINA,
  STAMINA,
  teamHp,
  W,
  CHAT,
  WEAPON_IDS,
  WEAPONS,
  type BatallaAction,
  type BatallaState,
  type WeaponId,
} from './logic';
import { Arena, clamp } from './arena';
import { BichoArt } from './bicho-art';
import { hush } from './voice';

type S = BatallaState;
type A = BatallaAction;

// ───────────────────────── pieces ─────────────────────────

function WindMeter({ wind, max }: { wind: number; max: number }) {
  if (max === 0) return <Text variant="tiny">🌙 Sin viento</Text>;
  const n = Math.round((Math.abs(wind) / Math.max(1, max)) * 3);
  const arrows = n === 0 ? '·' : (wind < 0 ? '⬅️' : '➡️').repeat(n);
  return <Text variant="tiny">💨 {arrows}</Text>;
}

function HoldButton({ label, onFire, disabled, color }: { label: string; onFire: () => void; disabled?: boolean; color?: string }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => {
        onFire();
        stop();
        timer.current = setInterval(onFire, 120);
      }}
      onPressOut={stop}
      style={({ pressed }) => ({
        minWidth: 46,
        height: 46,
        paddingHorizontal: 10,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: disabled ? '#CFCADB' : color ?? palette.cream,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: pressed ? `1px 1px 0px ${palette.ink}` : `3px 3px 0px ${palette.ink}`,
        transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
      })}
    >
      <Text style={{ fontSize: 20, lineHeight: 26 }}>{label}</Text>
    </Pressable>
  );
}


/** Phrases and emotes the kid picks: a 💬 button that opens a little tray. */
function ChatTray({ onPick, open, setOpen }: { onPick: (i: number) => void; open: boolean; setOpen: (v: boolean) => void }) {
  return (
    <View style={{ position: 'absolute', left: 6, top: 6, right: 70, alignItems: 'flex-start', gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Cerrar frases y emotes' : 'Decir algo o hacer un emote'}
        onPress={() => setOpen(!open)}
        style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: open ? palette.sunshine : 'rgba(255,247,236,0.9)', borderWidth: 1.5, borderColor: palette.ink }}
      >
        <Text style={{ fontSize: 16, lineHeight: 20 }}>{open ? '✖️' : '💬'}</Text>
      </Pressable>
      {open && (
        <Animated.View entering={ZoomIn.duration(140)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, maxWidth: 440, padding: 6, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `3px 3px 0px ${palette.ink}` }}>
          {CHAT.map((c, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={c.s || c.e}
              onPress={() => {
                onPick(i);
                setOpen(false);
              }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.sm, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: pressed ? palette.sunshine : '#FFFFFF' })}
            >
              <Text style={{ fontSize: 15, lineHeight: 19 }}>{c.e}</Text>
              {!!c.s && (
                <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
                  {c.s}
                </Text>
              )}
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

// ───────────────────────── board ─────────────────────────

/** "⏰ 12": seconds left in the turn (own timer, so the board doesn't redraw every tick). */
function TurnClock({ stateKey, turns, retreat, show, paused }: { stateKey: number; turns: number; retreat: boolean; show: boolean; paused: boolean }) {
  const keyAt = useRef(0);
  const turnAt = useRef(0);
  const [remaining, setRemaining] = useState(99);
  useEffect(() => {
    keyAt.current = Date.now();
  }, [stateKey]);
  useEffect(() => {
    turnAt.current = Date.now();
  }, [turns]);
  useEffect(() => {
    if (paused || !show) return;
    const tick = () => {
      const now = Date.now();
      setRemaining(Math.max(0, Math.ceil((retreat ? RETREAT_MS - (now - keyAt.current) : IDLE_MS - (now - turnAt.current)) / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [paused, show, retreat, stateKey, turns]);
  if (!show || remaining > 15) return null;
  return (
    <Text variant="bodyBold" color={remaining <= 5 ? palette.danger : undefined}>
      ⏰ {remaining}
    </Text>
  );
}

export function Board({ state, dispatch, chat, players, canAct, fx, reducedMotion, paused, difficulty }: TurnBoardProps<S, A>) {
  const [chatOpen, setChatOpen] = useState(false);
  const talk = chat ?? (canAct ? dispatch : null);
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const map = MAPS[state.map];
  const [voices, setVoices] = useState(true);
  /** A shot's animation is playing (reported by the Arena). */
  const [play, setPlay] = useState(false);

  useEffect(() => () => hush(), []);

  // ── camera size ──
  const kFit = stage.ready ? Math.min(stage.width / W, stage.height / H) : 1;
  const k = stage.ready ? Math.max(kFit, Math.min(1.15, stage.height / (H - 140))) : 1;
  const viewW = stage.width / k;
  const viewH = stage.height / k;
  const [panX, setPanX] = useState<number | null>(null);
  useEffect(() => setPanX(null), [state.active, state.turnTeam]);

  // ── aiming (local until "¡Lanzar!") ──
  const me = state.bichos[state.active];
  const ammo = state.ammo[state.turnTeam];
  const [weapon, setWeapon] = useState<WeaponId>('globo');
  const [aim, setAim] = useState({ a: 45, p: 55 });
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);
  const meFace = me?.face;
  useEffect(() => {
    setAim({ a: meFace !== undefined && meFace < 0 ? 135 : 45, p: 55 });
    setTarget(null);
    setWeapon('globo');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.active, state.turnTeam, state.turns]);
  const wdef = WEAPONS[weapon];
  const retreat = state.phase === 'retreat';
  const myTurn = canAct && (state.phase === 'aim' || retreat) && !play;
  const canThrow = myTurn && !retreat;
  const usable = (w: WeaponId) => (ammo?.[w] ?? 0) !== 0;
  useEffect(() => {
    if (!usable(weapon)) setWeapon('globo');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.key]);

  const aimNow = (w: { x: number; y: number }) => {
    if (!me || !canThrow) return;
    if (wdef.aim === 'target') {
      setTarget({ x: clamp(w.x, 10, W - 10), y: clamp(w.y, 0, H) });
      return;
    }
    if (wdef.aim !== 'throw') return;
    const dx = w.x - me.x;
    const dy = me.y - BR - w.y;
    const a = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    const p = Math.round(clamp(Math.hypot(dx, dy) / 2.2, 5, 100));
    setAim((x) => (x.a === a && x.p === p ? x : { a, p }));
    if ((dx >= 0 ? 1 : -1) !== me.face) dispatch({ t: 'face', dir: dx >= 0 ? 1 : -1 });
  };

  // A finger sends 60–240 moves per second and each one recalculates the flight: 30 per second look the same.
  const aiming = useRef<{ next: { x: number; y: number } | null; timer: ReturnType<typeof setTimeout> | null }>({ next: null, timer: null });
  const latestAim = useRef(aimNow);
  useEffect(() => {
    latestAim.current = aimNow;
  });
  const aimAt = (w: { x: number; y: number }) => {
    const q = aiming.current;
    if (q.timer) {
      q.next = w;
      return;
    }
    latestAim.current(w);
    const tick = () => {
      const next = q.next;
      q.next = null;
      q.timer = next ? setTimeout(tick, 33) : null;
      if (next) latestAim.current(next);
    };
    q.timer = setTimeout(tick, 33);
  };
  useEffect(() => {
    const q = aiming.current;
    return () => {
      if (q.timer) clearTimeout(q.timer);
    };
  }, []);

  const fire = () => {
    if (!canThrow || !usable(weapon)) return;
    if (wdef.aim === 'target') {
      if (!target) {
        juice.banner('Toca el mapa para elegir dónde 👆', { color: palette.sky });
        return;
      }
      dispatch({ t: 'fire', w: weapon, a: 0, p: 0, tx: target.x, ty: target.y });
      return;
    }
    dispatch({ t: 'fire', w: weapon, a: aim.a, p: aim.p });
  };
  const nudge = (da: number, dp: number) => {
    setAim((x) => {
      const dir = me && me.face < 0 ? -1 : 1;
      return { a: x.a + da * dir, p: clamp(x.p + dp, 5, 100) };
    });
  };

  // keyboard on web (↑ fire() itself ignores the retreat phase)
  const keys = useRef({ fire, nudge, dispatch, myTurn });
  useEffect(() => {
    keys.current = { fire, nudge, dispatch, myTurn };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const kk = keys.current;
      if (!kk.myTurn) return;
      const map: Record<string, () => void> = {
        ArrowLeft: () => kk.dispatch({ t: 'walk', dir: -1, n: 2 }),
        ArrowRight: () => kk.dispatch({ t: 'walk', dir: 1, n: 2 }),
        ArrowUp: () => kk.nudge(3, 0),
        ArrowDown: () => kk.nudge(-3, 0),
        w: () => kk.nudge(0, 4),
        s: () => kk.nudge(0, -4),
        ' ': () => kk.fire(),
        Enter: () => kk.fire(),
        j: () => kk.dispatch({ t: 'jump' }),
        b: () => kk.dispatch({ t: 'jump', back: true }),
      };
      const fn = map[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // trajectory preview (first moments of the flight)
  const preview = trajectory(canThrow, me, wdef, aim.a, aim.p, difficulty, map.gravity, state);

  // ── HUD bits ──
  const team = players[state.turnTeam];
  const turnText =
    state.phase === 'over'
      ? state.winner === null
        ? '¡Empate!'
        : `¡Ganó ${players[state.winner]?.name ?? 'un equipo'}! 🎉`
      : play || state.phase === 'show'
        ? '¡Miren eso! 👀'
        : retreat
          ? canAct
            ? '¡Escapa! 🏃 Muévete o salta antes que se acabe el tiempo'
            : `${me?.name ?? 'El bicho'} sale corriendo 🏃`
        : canAct
          ? `¡Te toca con ${me?.name ?? 'tu bicho'}!`
          : team?.cpu
            ? `${team.name} está pensando… 🤖`
            : `Turno de ${team?.name ?? '…'} (${me?.name ?? ''})`;

  const nameOf = (p: PlayerProfile | undefined) => p?.name ?? 'Equipo';

  return (
    <View style={{ flex: 1, gap: 8, padding: 8 }}>
      {/* HUD */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {players.map((p, t) => {
          const hp = teamHp(state, t);
          const max = state.bichos.filter((b) => b.team === t).length * MAX_HP;
          const out = hp === 0;
          return (
            <View
              key={t}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: radius.sm,
                borderWidth: 2,
                borderColor: palette.ink,
                backgroundColor: out ? '#CFCADB' : p.color,
                opacity: out ? 0.6 : 1,
                boxShadow: t === state.turnTeam && state.phase !== 'over' ? `3px 3px 0px ${palette.ink}` : undefined,
              }}
            >
              <Text style={{ fontSize: 14, lineHeight: 18 }}>{p.emoji}</Text>
              <Text variant="tiny" color={palette.ink} numberOfLines={1} style={{ maxWidth: 80, fontWeight: '800' }}>
                {nameOf(p)}
              </Text>
              <View style={{ width: 44, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round((hp / Math.max(1, max)) * 100)}%`, height: '100%', backgroundColor: palette.mint }} />
              </View>
            </View>
          );
        })}
        <View style={{ flex: 1 }} />
        <WindMeter wind={state.wind} max={map.wind} />
        <Pressable onPress={() => setVoices((v) => !v)} accessibilityRole="button" accessibilityLabel={voices ? 'Silenciar voces' : 'Activar voces'} hitSlop={8}>
          <Text style={{ fontSize: 18, lineHeight: 22 }}>{voices ? '🗣️' : '🤐'}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={1}>
          {turnText}
        </Text>
        <TurnClock stateKey={state.key} turns={state.turns} retreat={retreat} show={(retreat || state.phase === 'aim') && !play} paused={paused} />
        <Text variant="tiny" muted>
          {map.emoji} {map.name}
        </Text>
      </View>

      {/* Stage */}
      <Arena
        state={state}
        players={players}
        canAct={canAct}
        fx={fx}
        reducedMotion={reducedMotion}
        paused={paused}
        voices={voices}
        map={map}
        k={k}
        viewW={viewW}
        viewH={viewH}
        stageW={stage.width}
        stageH={stage.height}
        stageReady={stage.ready}
        onStageLayout={stage.onLayout}
        panX={panX}
        onPlaying={setPlay}
        me={me}
        canThrow={canThrow}
        aimA={aim.a}
        aimP={aim.p}
        target={target}
        weapon={weapon}
        preview={preview}
        onAimAt={aimAt}
      >
        {talk && state.phase !== 'over' && stage.ready && <ChatTray open={chatOpen} setOpen={setChatOpen} onPick={(i) => talk({ t: 'say', i })} />}
        {/* look around */}
        {stage.ready && viewW < W && (state.phase === 'aim' || retreat) && !play && (
          <View style={{ position: 'absolute', right: 6, top: 6, flexDirection: 'row', gap: 6 }}>
            <Pressable accessibilityLabel="Mirar a la izquierda" onPress={() => setPanX((x) => clamp((x ?? me?.x ?? W / 2) - viewW * 0.6, 0, W))} style={{ padding: 4, borderRadius: radius.sm, backgroundColor: 'rgba(255,247,236,0.85)', borderWidth: 1.5, borderColor: palette.ink }}>
              <Text style={{ fontSize: 14, lineHeight: 18 }}>👈</Text>
            </Pressable>
            <Pressable accessibilityLabel="Mirar a la derecha" onPress={() => setPanX((x) => clamp((x ?? me?.x ?? W / 2) + viewW * 0.6, 0, W))} style={{ padding: 4, borderRadius: radius.sm, backgroundColor: 'rgba(255,247,236,0.85)', borderWidth: 1.5, borderColor: palette.ink }}>
              <Text style={{ fontSize: 14, lineHeight: 18 }}>👉</Text>
            </Pressable>
          </View>
        )}
        {canThrow && wdef.aim !== 'melee' && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: 'rgba(30,27,46,0.7)' }}>
            <Text variant="tiny" color={palette.cream}>
              {wdef.aim === 'throw' ? `👆 Arrastra para apuntar · ${normAngle(aim.a)}° · fuerza ${aim.p}` : '👆 Toca el mapa para elegir el lugar'}
            </Text>
          </View>
        )}
      </Arena>
      {/* Controls */}
      {state.phase !== 'over' && (
        <View style={{ gap: 6, opacity: myTurn ? 1 : 0.55 }} pointerEvents={myTurn ? 'auto' : 'none'}>
          {retreat ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine }}>
              <Text style={{ fontSize: 20, lineHeight: 24 }}>🏃</Text>
              <Text variant="small" color={palette.ink} style={{ flex: 1, fontWeight: '800' }}>
                ¡A esconderse! Camina, salta o haz un salto mortal antes de que vuelvan a disparar.
              </Text>
            </View>
          ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
            {WEAPON_IDS.filter((w) => !WEAPONS[w].rare || (ammo?.[w] ?? 0) !== 0).map((w) => {
              const left = ammo?.[w] ?? 0;
              const sel = weapon === w;
              return (
                <Pressable
                  key={w}
                  disabled={left === 0}
                  onPress={() => {
                    setWeapon(w);
                    setTarget(null);
                    fx.tap();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${WEAPONS[w].name}${left < 0 ? '' : `, quedan ${left}`}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    height: 38,
                    borderRadius: radius.md,
                    borderWidth: 2,
                    borderColor: palette.ink,
                    backgroundColor: left === 0 ? '#CFCADB' : sel ? palette.sunshine : palette.cream,
                    opacity: left === 0 ? 0.5 : 1,
                    boxShadow: sel ? `3px 3px 0px ${palette.ink}` : undefined,
                  }}
                >
                  <Text style={{ fontSize: 18, lineHeight: 22 }}>{WEAPONS[w].emoji}</Text>
                  <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
                    {left < 0 ? '∞' : left}
                    {WEAPONS[w].rare ? '✨' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          )}
          {!retreat && (
            <Text variant="tiny" muted numberOfLines={1}>
              {wdef.emoji} {wdef.name}: {wdef.hint}
            </Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <HoldButton label="◀" onFire={() => dispatch({ t: 'walk', dir: -1, n: 2 })} />
            <HoldButton label="⤴" onFire={() => dispatch({ t: 'jump' })} />
            <HoldButton label="🤸" onFire={() => dispatch({ t: 'jump', back: true })} />
            <HoldButton label="▶" onFire={() => dispatch({ t: 'walk', dir: 1, n: 2 })} />
            {wdef.aim === 'throw' && !retreat && (
              <>
                <HoldButton label="↺" onFire={() => nudge(2, 0)} color={palette.sky} />
                <HoldButton label="↻" onFire={() => nudge(-2, 0)} color={palette.sky} />
                <HoldButton label="−" onFire={() => nudge(0, -3)} color={palette.bubblegum} />
                <HoldButton label="+" onFire={() => nudge(0, 3)} color={palette.bubblegum} />
              </>
            )}
            <View style={{ flex: 1, minWidth: 8 }} />
            {retreat ? (
              <Button label="¡Listo!" variant="mint" size="md" onPress={() => dispatch({ t: 'pass' })} />
            ) : (
              <>
                <Button label="Pasar" variant="ghost" size="sm" onPress={() => dispatch({ t: 'pass' })} />
                <Button label={`${wdef.tool ? 'Usar' : '¡Lanzar!'} ${wdef.emoji}`} size="md" onPress={fire} disabled={!canThrow || !usable(weapon)} />
              </>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="tiny" muted>
              🦶 Pasos
            </Text>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.border, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((state.stamina / (retreat ? RETREAT_STAMINA : STAMINA)) * 100)}%`, height: '100%', backgroundColor: retreat ? palette.sunshine : palette.mint }} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}


/** First moments of the flight for the aim preview (a few dozen physics steps). */
function trajectory(canThrow: boolean, me: S['bichos'][number] | undefined, wdef: (typeof WEAPONS)[WeaponId], a: number, pw: number, difficulty: string, gravity: number, state: S) {
  if (!canThrow || !me || wdef.aim !== 'throw') return [];
  const v = launch(a, pw, wdef);
  let { x, y } = muzzle(me, a);
  let { vx, vy } = v;
  const pts: { x: number; y: number }[] = [];
  const steps = difficulty === 'facil' ? 60 : difficulty === 'normal' ? 38 : 22;
  for (let i = 1; i <= steps; i++) {
    vy += gravity * wdef.gravity * (1 / 60);
    vx += state.wind * wdef.wind * (1 / 60);
    x += vx / 60;
    y += vy / 60;
    if (y >= groundAt(state.top, x) || objAt(state.objs, x, y, 2)) break;
    if (i % 4 === 0) pts.push({ x, y });
  }
  return pts;
}

const normAngle = (a: number) => {
  const x = ((a % 360) + 360) % 360;
  return x > 90 && x <= 270 ? 180 - x : x > 270 ? x - 360 : x;
};

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <View>
        <BichoArt color={palette.tangerine} hat="crown" mood="brave" face={1} size={size * 0.9} uid={-1} />
        <Text style={{ position: 'absolute', right: -size * 0.1, top: -size * 0.05, fontSize: size * 0.34, lineHeight: size * 0.42 }}>🎈</Text>
      </View>
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'batalla',
  title: 'Batalla de Bichos',
  tagline: 'Globos, sandías y pastelazos por turnos',
  emoji: '🎈',
  color: palette.bubblegum,
  category: 'fiesta',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  isNew: true,
  thumb: Thumb,
  variants: {
    label: 'Mapa',
    options: [{ value: 'sorpresa', label: '🎲 Sorpresa' }, ...MAP_IDS.map((m) => ({ value: m, label: `${MAPS[m].emoji} ${MAPS[m].name}` }))],
    default: 'sorpresa',
  },
  rules: [
    'Cada equipo tiene bichitos. Por turnos de 30 segundos ⏰, mueve a tu bicho (los pasos son limitados 🦶) y lanza algo divertido.',
    'Salta ⤴ o haz un salto mortal 🤸 para subirte a techos, muros y puentes. ¡Escóndete detrás de las casas!',
    'Después de lanzar tienes unos segunditos para escapar 🏃.',
    'Los tambores rojos explotan si les pegas 💥. El tablón 🪵 y el pico ⛏️ sirven para armar escondites.',
    'Arrastra el dedo en el mapa para apuntar: más lejos = más fuerza. Luego toca "¡Lanzar!".',
    'Ojo con el viento 💨: mueve los globos y las cosas livianas.',
    'Los cráteres cambian el mapa. ¡Si empujas a un bicho al agua o fuera del mapa, se va a nadar!',
    'De cerquita: martillo 🔨, súper puño 🥊 y bate 🏏 (¡jonrón!). De lejos: mortero 🎉, racimo de uvas 🍇, ataque aéreo ✈️ y la Piña Aleluya 🍍.',
    'Los que caminan solitos: vacas locas 🐄, oveja explosiva 🐑 (salta muros) y la abuelita bailarina 👵.',
    'A veces pasa un avión ✈️ que tira cajas 📦 en paracaídas con lo más poderoso: banana bomba 🍌, súper oveja 🦸, burro de piedra 🫏 y terremoto 🫨.',
    'Toca 💬 para decir una frase o hacer un emote, ¡aunque no sea tu turno!',
    'Recoge cajas 🎁 (cosas nuevas) y 💖 (vida). Gana el último equipo en pie.',
    'Después de varias rondas sube la marea 🌊: ¡apúrate!',
  ],
  component: turnBasedComponent(game, Board),
};
