/**
 * "Dibuja y adivina" stage. The drawer sees the word and the brushes; the rest see the drawing grow
 * (finished strokes come in the session, the stroke being drawn over the live channel) and type
 * their guess. The host checks it: the first right answer wins the round.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { Avatar, Button, Text, TextField } from '@/components/ui';
import { pathFrom } from '@/features/arcade/games/pinta-adivina/logic';
import { fx } from '@/features/arcade/fx';
import { formatNumber } from '@/lib/format';
import { palette, radius } from '@/theme/tokens';
import { decodePoints, DIBUJO_COLORS, DIBUJO_WIDTHS, encodePoints, MAX_INK, type DibujoData, type DibujoStroke } from '../logic/dibujo';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { utf8Decode, utf8Encode } from '../util';
import { Confetti, haptic, nameOf, type PeopleMap } from './common';

const MUTED = '#A49DBB';
/** Points per stroke before it's cut in two (keeps each action small). */
const MAX_POINTS = 380;
const LIVE_MS = 90;

interface Live {
  sid: string;
  /** Index the stroke will take once committed. */
  n: number;
  c: number;
  w: number;
  p: string;
}

/** "para ti" / "para Ana". */
const forWhom = (people: PeopleMap, id: string) => (people[id]?.local ? 'ti' : nameOf(people, id));

/** A live-stroke packet from the drawer, or null (other games share the live channel). */
function parseLive(bytes: Uint8Array): Live | null {
  try {
    const m = JSON.parse(utf8Decode(bytes)) as Live & { k?: string };
    return m.k === 'dib' && typeof m.p === 'string' ? m : null;
  } catch {
    return null;
  }
}

const strokePath = (p: string, side: number) => pathFrom(decodePoints(p).map((q) => ({ x: q.x * side, y: q.y * side })));

function StrokeView({ s, side }: { s: Pick<DibujoStroke, 'c' | 'w' | 'p'>; side: number }) {
  const d = useMemo(() => strokePath(s.p, side), [s.p, side]);
  return <Path d={d} stroke={DIBUJO_COLORS[s.c] ?? palette.ink} strokeWidth={Math.max(2, (DIBUJO_WIDTHS[s.w] ?? 0.02) * side)} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

export function DibujoStage({ api, session, people, width }: { api: CallGameApi; session: GameSession; people: PeopleMap; width: number }) {
  const d = session.data as DibujoData;
  if (session.over) return <Final api={api} session={session} people={people} width={width} />;
  return <Round api={api} session={session} people={people} d={d} />;
}

function Round({ api, session, people, d }: { api: CallGameApi; session: GameSession; people: PeopleMap; d: DibujoData }) {
  const iDraw = !!api.me && api.me === d.drawer && !api.readOnly;
  const canGuess = !api.readOnly && api.isPlayer && !iDraw && d.phase === 'draw';
  const [area, setArea] = useState({ w: 0, h: 0 });
  const side = Math.max(0, Math.min(area.w, area.h, 560));
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);

  // ── drawing (drawer) ──
  const pts = useRef<{ x: number; y: number }[]>([]);
  const lastLive = useRef(0);
  const [mine, setMine] = useState<{ c: number; w: number; p: string } | null>(null);
  const [pending, setPending] = useState<{ at: number; s: DibujoStroke; t: number }[]>([]);
  const inkFull = d.ink >= MAX_INK * 0.95;

  const sendLive = (p: string, force = false) => {
    const now = Date.now();
    if (!force && now - lastLive.current < LIVE_MS) return;
    lastLive.current = now;
    const live: Live = { sid: session.sid, n: d.strokes.length + pending.length, c: color, w: size, p };
    api.rt.send(utf8Encode(JSON.stringify({ k: 'dib', ...live })));
  };
  const commit = () => {
    if (!pts.current.length) return;
    const p = encodePoints(pts.current.length === 1 ? [pts.current[0], { x: pts.current[0].x + 0.002, y: pts.current[0].y + 0.002 }] : pts.current);
    const s: DibujoStroke = { c: color, w: size, p };
    setPending((list) => [...list, { at: d.strokes.length + list.length, s, t: Date.now() }]);
    api.act({ type: 'stroke', ...s });
  };
  const onStart = (x: number, y: number) => {
    if (!iDraw || d.phase !== 'draw' || !side || inkFull) return;
    pts.current = [{ x: x / side, y: y / side }];
    setMine({ c: color, w: size, p: encodePoints(pts.current) });
  };
  const onMove = (x: number, y: number) => {
    if (!pts.current.length || !side) return;
    const q = { x: Math.min(1, Math.max(0, x / side)), y: Math.min(1, Math.max(0, y / side)) };
    const prev = pts.current[pts.current.length - 1];
    if ((q.x - prev.x) ** 2 + (q.y - prev.y) ** 2 < 0.006 ** 2) return;
    pts.current.push(q);
    if (pts.current.length >= MAX_POINTS) {
      // long stroke: commit this part and keep drawing from the last point
      commit();
      pts.current = [q];
    }
    const p = encodePoints(pts.current);
    setMine({ c: color, w: size, p });
    sendLive(p);
  };
  const onEnd = () => {
    if (!pts.current.length) return;
    commit();
    pts.current = [];
    setMine(null);
  };
  // committed strokes arrived (or the host refused them): drop the local copies
  useEffect(() => {
    setPending((list) => list.filter((x) => x.at >= d.strokes.length && Date.now() - x.t < 4000));
  }, [d.strokes.length]);
  useEffect(() => {
    setPending([]);
    setMine(null);
    pts.current = [];
  }, [d.turn, d.word]);

  // ── live stroke from the drawer (guessers) ──
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => {
    if (iDraw) return;
    return api.rt.subscribe((from, bytes) => {
      if (from !== d.drawer) return;
      const m = parseLive(bytes);
      if (m && m.sid === session.sid) setLive(m);
    });
  }, [api.rt, iDraw, d.drawer, session.sid]);
  const liveShown = live && live.n >= d.strokes.length && d.phase === 'draw' ? live : null;

  const pan = usePanGesture({
    runOnJS: true,
    enabled: iDraw && d.phase === 'draw',
    minDistance: 0,
    maxPointers: 1,
    onBegin: (e) => onStart(e.x, e.y),
    onUpdate: (e) => onMove(e.x, e.y),
    onFinalize: () => onEnd(),
  });

  // ── guesses ──
  const [text, setText] = useState('');
  const [sent, setSent] = useState(0);
  const myTries = api.me ? (d.tries[api.me] ?? 0) : 0;
  const nearAt = api.me ? d.near[api.me] : undefined;
  const [, force] = useState(0);
  const near = !!nearAt && api.hostNow() - nearAt < 3000;
  useEffect(() => {
    if (!nearAt) return;
    const t = setTimeout(() => force((n) => n + 1), 3100);
    return () => clearTimeout(t);
  }, [nearAt]);
  useEffect(() => {
    setText('');
    setSent(0);
  }, [d.turn]);
  const guess = () => {
    const t = text.trim();
    if (!t || !canGuess) return;
    api.act({ type: 'guess', text: t.slice(0, 40) });
    setSent((n) => n + 1);
    setText('');
    fx.tap();
  };

  // ── round end feedback ──
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const key = `${d.turn}:${d.word}:${d.phase}`;
    if (d.phase !== 'reveal' || seen.current === key) return;
    seen.current = key;
    if (d.winner && (d.winner === api.me || iDraw)) {
      fx.win();
      haptic('success');
    } else if (d.winner) fx.good();
    else {
      fx.bad();
      haptic('warning');
    }
  }, [d.phase, d.turn, d.word, d.winner, api.me, iDraw]);

  const ranked = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));
  const shown: DibujoStroke[] = [...d.strokes, ...(iDraw ? pending.filter((x) => x.at >= d.strokes.length).map((x) => x.s) : [])];

  return (
    <View style={{ flex: 1, gap: 8 }}>
      {/* scores */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0 }}>
        {ranked.map((p) => (
          <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: p === d.drawer ? palette.sunshine : palette.night3 }}>
            <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={22} />
            <Text variant="tiny" color={p === d.drawer ? palette.ink : palette.moon} numberOfLines={1}>
              {p === d.drawer ? '✏️ ' : ''}
              {nameOf(people, p)} · {formatNumber(session.scores[p] ?? 0)}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* word / hint */}
      {iDraw && d.phase === 'draw' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: `3px 3px 0px ${palette.ink}` }}>
          <View style={{ flex: 1 }}>
            <Text variant="tiny" color={palette.ink}>
              🤫 DIBUJA, SIN LETRAS NI NÚMEROS
            </Text>
            <Text variant="h2" color={palette.ink} numberOfLines={1}>
              {d.word}
            </Text>
          </View>
          {d.skips < 2 && <Button label="Otra palabra" size="sm" variant="secondary" onPress={() => api.act({ type: 'skip' })} />}
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text variant="tiny" color={MUTED}>
            {d.phase === 'draw' ? `${nameOf(people, d.drawer).toUpperCase()} ESTÁ DIBUJANDO · ${[...d.mask].filter((ch) => ch !== ' ').length} LETRAS` : 'ERA'}
          </Text>
          <RNText accessibilityLabel={d.phase === 'draw' ? `Pista: ${d.mask.filter((ch) => ch !== '_').join('') || 'sin letras aún'}` : d.mask.join('')} style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, letterSpacing: d.phase === 'draw' ? 6 : 2, color: palette.moon }}>
            {d.mask.join('')}
          </RNText>
        </View>
      )}

      {canGuess && (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextField value={text} onChangeText={setText} placeholder="¿Qué es? Escríbelo aquí…" maxLength={40} autoCorrect={false} autoCapitalize="none" returnKeyType="send" onSubmitEditing={guess} blurOnSubmit={false} containerStyle={{ flex: 1 }} accessibilityLabel="Tu respuesta" />
            <Button label="Enviar" onPress={guess} disabled={!text.trim()} />
          </View>
          <Text variant="tiny" color={near ? palette.sunshine : MUTED}>
            {near ? '¡Casi! 🔥 Revisa cómo lo escribiste' : sent > 0 && myTries > 0 ? `No es esa… ¡sigue intentando! (${myTries})` : 'El primero que la escriba bien gana 🏆'}
          </Text>
        </View>
      )}

      {/* canvas */}
      <View style={{ flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {side > 0 && (
          <GestureDetector gesture={pan}>
            <View accessibilityLabel={iDraw ? 'Lienzo: dibuja con el dedo' : 'Dibujo'} style={{ width: side, height: side, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, overflow: 'hidden', backgroundColor: palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
              <Svg width={side} height={side}>
                <Rect x={0} y={0} width={side} height={side} fill={palette.cream} />
                {shown.map((s, i) => (
                  <StrokeView key={i} s={s} side={side} />
                ))}
                {iDraw && mine && <StrokeView s={mine} side={side} />}
                {!iDraw && liveShown && <StrokeView s={liveShown} side={side} />}
              </Svg>
              {d.phase === 'reveal' && (
                <Animated.View entering={FadeIn.duration(180)} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.55)', padding: 14 }}>
                  <Animated.View entering={ZoomIn.springify().damping(13).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 6, padding: 16, borderRadius: radius.xl, borderWidth: 2, borderColor: palette.ink, backgroundColor: d.winner ? palette.mint : palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
                    <RNText style={{ fontSize: 40 }}>{d.winner ? '🎉' : '⏰'}</RNText>
                    <Text variant="h3" color={palette.ink} center>
                      {d.winner ? (d.winner === api.me ? '¡La adivinaste!' : `¡${nameOf(people, d.winner)} la adivinó!`) : '¡Se acabó el tiempo!'}
                    </Text>
                    <Text variant="bodyBold" color={palette.ink} center>
                      Era {d.word.toUpperCase()}
                    </Text>
                    {d.winner && (
                      <Text variant="tiny" color={palette.ink} center>
                        +2 para {forWhom(people, d.winner)} · +1 para {forWhom(people, d.drawer)}
                      </Text>
                    )}
                  </Animated.View>
                </Animated.View>
              )}
            </View>
          </GestureDetector>
        )}
      </View>

      {/* brushes */}
      {iDraw && d.phase === 'draw' && (
        <View style={{ gap: 6 }}>
          {inkFull && (
            <Text variant="tiny" color={palette.sunshine} center>
              ¡Se acabó la tinta! 🖍️ Deshaz algo o borra para seguir.
            </Text>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, alignItems: 'center' }}>
            {DIBUJO_COLORS.map((c, i) => (
              <Pressable key={c} accessibilityRole="button" accessibilityLabel={`Color ${i + 1}`} accessibilityState={{ selected: i === color }} onPress={() => (setColor(i), fx.tap())} style={{ width: 30, height: 30, borderRadius: 15, borderWidth: i === color ? 4 : 2, borderColor: i === color ? palette.moon : palette.ink, backgroundColor: c }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, alignItems: 'center' }}>
            {DIBUJO_WIDTHS.map((_, i) => (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Pincel ${['fino', 'mediano', 'grueso'][i]}`} accessibilityState={{ selected: i === size }} onPress={() => setSize(i)} style={{ width: 40, height: 40, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: i === size ? palette.sunshine : palette.night3 }}>
                <View style={{ width: 6 + i * 7, height: 6 + i * 7, borderRadius: 20, backgroundColor: DIBUJO_COLORS[color], borderWidth: 1.5, borderColor: palette.ink }} />
              </Pressable>
            ))}
            <Button label="↩️ Deshacer" size="sm" variant="secondary" disabled={!d.strokes.length} onPress={() => api.act({ type: 'undo' })} />
            <Button label="🗑️ Borrar" size="sm" variant="secondary" disabled={!d.strokes.length} onPress={() => api.act({ type: 'clear' })} />
          </View>
        </View>
      )}
    </View>
  );
}

function Final({ api, session, people, width }: { api: CallGameApi; session: GameSession; people: PeopleMap; width: number }) {
  const ranked = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));
  const iWon = !!api.me && session.winners.includes(api.me);
  const [h, setH] = useState(0);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Text variant="h2" color={palette.sunshine} center>
        {iWon ? '¡Ganaste! 🎨🥳' : session.winners.length ? `¡${session.winners.map((w) => nameOf(people, w)).join(' y ')} gana!` : '¡Qué buenos dibujos! 🎨'}
      </Text>
      <View style={{ gap: 6, width: '100%', maxWidth: 360 }}>
        {ranked.map((p, i) => (
          <Animated.View key={p} entering={ZoomIn.delay(120 * i).springify()} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: i === 0 ? palette.sunshine : palette.night3 }}>
            <RNText style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}°`}</RNText>
            <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={30} />
            <Text variant="bodyBold" color={i === 0 ? palette.ink : palette.moon} style={{ flex: 1 }} numberOfLines={1}>
              {nameOf(people, p)}
            </Text>
            <Text variant="bodyBold" color={i === 0 ? palette.ink : palette.moon}>
              {formatNumber(session.scores[p] ?? 0)}
            </Text>
          </Animated.View>
        ))}
      </View>
      {api.isHost ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {api.canRestart && <Button label="Otra vez 🔁" size="sm" variant="primary" onPress={api.restart} />}
          <Button label="Terminar" size="sm" variant="secondary" onPress={api.end} />
        </View>
      ) : (
        <Text variant="small" color={MUTED}>
          Esperando a {nameOf(people, session.host)}… ⏳
        </Text>
      )}
      {h > 0 && <Confetti key={session.sid} width={width - 24} height={h} />}
    </View>
  );
}
