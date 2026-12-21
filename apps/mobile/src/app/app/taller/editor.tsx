import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Play, Plus, Undo2, Wand2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Chip, EmptyState, IconButton, NumberField, PandiLoader, Screen, Segmented, Text, TextField } from '@/components/ui';
import { EmojiPickModal, GamePreview, IdeaModal, LevelPicker } from '@/features/taller/parts';
import {
  COLOR_KEYS,
  colorOf,
  DEFAULT_MESSAGES,
  EFFECT_INFO,
  EFFECTS,
  LIMITS,
  MECHANIC_INFO,
  MECHANICS,
  normalizeSpec,
  SCENE_INFO,
  SCENES,
  type Effect,
  type GameSpec,
  type GoalType,
  type Mechanic,
} from '@/features/taller/spec';
import { saveGame, useTaller } from '@/features/taller/store';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const POINT_STEPS = [5, 10, 20, 30, 50];
const GOAL_POINTS = [100, 200, 300, 500];
const GOAL_SECONDS = [30, 45, 60, 90];
const POWER_EMOJI: Record<Effect, string> = { escudo: '🛡️', vida: '💖', lento: '🐢', doble: '💎' };
const FRESH_GOOD = ['⭐', '🍓', '🪙', '🎁', '🍀', '💖', '🍪'];
const FRESH_BAD = ['🪨', '🌵', '👾', '🔥', '🧅'];

type PickTarget = { kind: 'game' } | { kind: 'hero' } | { kind: 'good'; i: number } | { kind: 'bad'; i: number } | { kind: 'power'; i: number };

function EmojiButton({ emoji, label, onPress, size = 52 }: { emoji: string; label: string; onPress: () => void; size?: number }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: pressed ? palette.sunshine : theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', boxShadow: `2px 2px 0px ${theme.colors.shadow}` })}
    >
      <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.66 }}>{emoji}</Text>
    </Pressable>
  );
}

export default function TallerEditor() {
  const params = useLocalSearchParams<{ id?: string }>();
  const store = useTaller();
  const { theme } = useTheme();
  const c = theme.colors;
  const saved = store.games.find((g) => g.id === params.id);
  const [spec, setSpec] = useState<GameSpec | null>(null);
  const [pick, setPick] = useState<PickTarget | null>(null);
  const [ideaOpen, setIdeaOpen] = useState(false);
  const [undo, setUndo] = useState<GameSpec | null>(null);
  const dirty = useRef(false);

  // load once the library is ready
  useEffect(() => {
    if (!spec && saved) setSpec(saved.spec);
  }, [saved, spec]);

  // autosave (debounced) so nothing a kid makes is ever lost
  useEffect(() => {
    if (!spec || !params.id || !dirty.current) return;
    const t = setTimeout(() => {
      saveGame(spec, { id: params.id });
      dirty.current = false;
    }, 350);
    return () => clearTimeout(t);
  }, [spec, params.id]);
  const flush = () => {
    if (spec && params.id && dirty.current) {
      saveGame(spec, { id: params.id });
      dirty.current = false;
    }
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);

  if (!store.loaded) return <PandiLoader fullscreen />;
  if (!saved || !spec) {
    return (
      <Screen back="/app/taller">
        <EmptyState emoji="🛠️" title="Ese juego ya no está" message="Vuelve al Taller y elige otro." action={<Button label="Ir al Taller" onPress={() => router.replace('/app/taller' as Href)} />} />
      </Screen>
    );
  }

  const update = (patch: Partial<GameSpec>) => {
    dirty.current = true;
    setSpec((s) => (s ? { ...s, ...patch } : s));
  };
  const used = new Set([...spec.good.map((g) => g.emoji), ...spec.bad.map((b) => b.emoji), ...spec.powerups.map((p) => p.emoji)]);
  const fresh = (list: string[]) => list.find((e) => !used.has(e)) ?? null;

  const setMechanic = (m: Mechanic) => {
    // keep the kid's own messages; swap only the untouched defaults
    const old = DEFAULT_MESSAGES[spec.mechanic];
    const next = DEFAULT_MESSAGES[m];
    update({
      mechanic: m,
      messages: { start: spec.messages.start === old.start ? next.start : spec.messages.start, win: spec.messages.win === old.win ? next.win : spec.messages.win, lose: spec.messages.lose === old.lose ? next.lose : spec.messages.lose },
    });
  };

  const onPicked = (emoji: string) => {
    if (!pick) return;
    if (pick.kind === 'game') return update({ emoji });
    if (pick.kind === 'hero') return update({ hero: { ...spec.hero, kind: 'emoji', emoji } });
    if (used.has(emoji)) return; // each thing needs its own emoji
    if (pick.kind === 'good') update({ good: spec.good.map((g, i) => (i === pick.i ? { ...g, emoji } : g)) });
    else if (pick.kind === 'bad') update({ bad: spec.bad.map((b, i) => (i === pick.i ? { emoji } : b)) });
    else update({ powerups: spec.powerups.map((p, i) => (i === pick.i ? { ...p, emoji } : p)) });
  };

  const setGoalType = (type: GoalType) => update({ goal: { type, value: type === 'puntos' ? 200 : type === 'tiempo' ? 45 : 0 } });
  const tryIt = () => {
    flush();
    router.push(`/app/taller/jugar?id=${saved.id}&from=editor` as Href);
  };
  const row = { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' } as const;

  return (
    <Screen
      title="Editar juego"
      subtitle="Se guarda solo mientras cambias cosas ✅"
      back="/app/taller"
      maxWidth={760}
      actions={<Button label="Probar" icon={Play} size="sm" onPress={tryIt} />}
    >
      <Card lift={4}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <GamePreview spec={spec} size={88} />
          <View style={{ flex: 1, gap: 8, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <EmojiButton emoji={spec.emoji} label="Cambiar el emoji del juego" onPress={() => setPick({ kind: 'game' })} />
              <TextField label="Nombre del juego" value={spec.title} onChangeText={(t) => update({ title: t.slice(0, LIMITS.title) })} maxLength={LIMITS.title} containerStyle={{ flex: 1 }} />
            </View>
            <View style={row}>
              <Button label="Cambiar con IA" icon={Wand2} size="sm" variant="secondary" onPress={() => setIdeaOpen(true)} />
              {undo && (
                <Button
                  label="Deshacer"
                  icon={Undo2}
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    update(undo);
                    setUndo(null);
                  }}
                />
              )}
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="h3">¿Cómo se juega?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MECHANICS.map((m) => {
              const sel = spec.mechanic === m;
              const info = MECHANIC_INFO[m];
              return (
                <Pressable
                  key={m}
                  onPress={() => setMechanic(m)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`${info.title}. ${info.how}`}
                  style={{ flexGrow: 1, flexBasis: 150, padding: 10, gap: 2, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: sel ? palette.sunshine : c.surfaceAlt, boxShadow: sel ? `3px 3px 0px ${c.shadow}` : undefined }}
                >
                  <Text style={{ fontSize: 26, lineHeight: 32 }}>{info.emoji}</Text>
                  <Text variant="bodyBold" color={sel ? palette.ink : undefined}>
                    {info.title}
                  </Text>
                  <Text variant="tiny" color={sel ? palette.ink : c.textMuted}>
                    {info.how}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="h3">Tu héroe</Text>
          <Segmented
            options={[
              { value: 'bicho', label: '🐼 Bicho Pandi' },
              { value: 'emoji', label: '😀 Un emoji' },
            ]}
            value={spec.hero.kind}
            onChange={(kind) => update({ hero: { ...spec.hero, kind } })}
          />
          {spec.hero.kind === 'bicho' ? (
            <View style={row} accessibilityRole="radiogroup" accessibilityLabel="Color del héroe">
              {COLOR_KEYS.map((k) => (
                <Pressable
                  key={k}
                  onPress={() => update({ hero: { ...spec.hero, color: k } })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: spec.hero.color === k }}
                  accessibilityLabel={`Color ${k}`}
                  style={{ width: 40, height: 40, borderRadius: 20, borderWidth: spec.hero.color === k ? 4 : 2, borderColor: c.border, backgroundColor: colorOf(k) }}
                />
              ))}
            </View>
          ) : (
            <View style={row}>
              <EmojiButton emoji={spec.hero.emoji} label="Cambiar el emoji del héroe" onPress={() => setPick({ kind: 'hero' })} />
              <Text muted style={{ flex: 1 }}>
                Toca para elegir quién es tu héroe.
              </Text>
            </View>
          )}
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="h3">Escenario</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SCENES.map((s) => (
              <Chip key={s} label={`${SCENE_INFO[s].emoji} ${SCENE_INFO[s].title}`} selected={spec.scene === s} color={SCENE_INFO[s].dark ? undefined : SCENE_INFO[s].bg} onPress={() => update({ scene: s })} />
            ))}
          </View>
        </View>
      </Card>

      <Card tint={palette.mint}>
        <View style={{ gap: 10 }}>
          <Text variant="h3" color={palette.ink}>
            Cosas buenas (dan puntos)
          </Text>
          {spec.good.map((g, i) => (
            <View key={i} style={row}>
              <EmojiButton emoji={g.emoji} label={`Cambiar ${g.emoji}`} onPress={() => setPick({ kind: 'good', i })} size={46} />
              <View style={{ flex: 1, minWidth: 190 }}>
                <Segmented options={POINT_STEPS.map((p) => ({ value: String(p), label: `+${p}` }))} value={String(POINT_STEPS.reduce((a, b) => (Math.abs(b - g.points) < Math.abs(a - g.points) ? b : a)))} onChange={(v) => update({ good: spec.good.map((x, j) => (j === i ? { ...x, points: Number(v) } : x)) })} />
              </View>
              {spec.good.length > 1 && <IconButton icon={X} label={`Quitar ${g.emoji}`} size={36} variant="ghost" onPress={() => update({ good: spec.good.filter((_, j) => j !== i) })} />}
            </View>
          ))}
          {spec.good.length < LIMITS.good && fresh(FRESH_GOOD) && <Button label="Agregar otra" icon={Plus} size="sm" variant="secondary" onPress={() => update({ good: [...spec.good, { emoji: fresh(FRESH_GOOD)!, points: 10 }] })} style={{ alignSelf: 'flex-start' }} />}
        </View>
      </Card>

      <Card tint={palette.bubblegum}>
        <View style={{ gap: 10 }}>
          <Text variant="h3" color={palette.ink}>
            Cosas malas (quitan una vida)
          </Text>
          <View style={row}>
            {spec.bad.map((b, i) => (
              <View key={i} style={{ alignItems: 'center' }}>
                <EmojiButton emoji={b.emoji} label={`Cambiar ${b.emoji}`} onPress={() => setPick({ kind: 'bad', i })} size={46} />
                <IconButton icon={X} label={`Quitar ${b.emoji}`} size={30} variant="ghost" onPress={() => update({ bad: spec.bad.filter((_, j) => j !== i) })} />
              </View>
            ))}
            {spec.bad.length < LIMITS.bad && fresh(FRESH_BAD) && <Button label="Agregar" icon={Plus} size="sm" variant="secondary" onPress={() => update({ bad: [...spec.bad, { emoji: fresh(FRESH_BAD)! }] })} />}
          </View>
          {spec.bad.length === 0 && (
            <Text variant="small" color={palette.ink}>
              Sin cosas malas el juego es puro relajo. ¡Agrega una para más emoción!
            </Text>
          )}
        </View>
      </Card>

      <Card tint={palette.sky}>
        <View style={{ gap: 10 }}>
          <Text variant="h3" color={palette.ink}>
            Potenciadores
          </Text>
          {spec.powerups.map((p, i) => (
            <View key={i} style={{ gap: 6 }}>
              <View style={row}>
                <EmojiButton emoji={p.emoji} label={`Cambiar ${p.emoji}`} onPress={() => setPick({ kind: 'power', i })} size={46} />
                <Text variant="small" color={palette.ink} style={{ flex: 1 }}>
                  {EFFECT_INFO[p.effect].what}
                </Text>
                <IconButton icon={X} label={`Quitar ${p.emoji}`} size={36} variant="ghost" onPress={() => update({ powerups: spec.powerups.filter((_, j) => j !== i) })} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {EFFECTS.map((e) => (
                  <Chip key={e} small label={`${EFFECT_INFO[e].emoji} ${EFFECT_INFO[e].title}`} selected={p.effect === e} onPress={() => update({ powerups: spec.powerups.map((x, j) => (j === i ? { ...x, effect: e } : x)) })} />
                ))}
              </View>
            </View>
          ))}
          {spec.powerups.length < LIMITS.powerups && (
            <Button
              label="Agregar potenciador"
              icon={Plus}
              size="sm"
              variant="secondary"
              style={{ alignSelf: 'flex-start' }}
              onPress={() => {
                const effect = EFFECTS.find((e) => !spec.powerups.some((p) => p.effect === e) && !used.has(POWER_EMOJI[e])) ?? 'escudo';
                const emoji = used.has(POWER_EMOJI[effect]) ? fresh(['🧲', '🪄', '🔮', '🌟']) : POWER_EMOJI[effect];
                if (emoji) update({ powerups: [...spec.powerups, { emoji, effect }] });
              }}
            />
          )}
        </View>
      </Card>

      <Card>
        <View style={{ gap: 14 }}>
          <Text variant="h3">Ajustes</Text>
          <LevelPicker label="Velocidad" value={spec.speed} max={5} onChange={(speed) => update({ speed })} low="🐢" high="🚀" />
          <LevelPicker label="Cantidad de cosas" value={spec.amount} max={5} onChange={(amount) => update({ amount })} low="🫥" high="🌧️" />
          {(spec.mechanic === 'salta' || spec.mechanic === 'atrapa') && <LevelPicker label={spec.mechanic === 'salta' ? 'Salto (pesado → lunar)' : 'Caída (rápida → flotando)'} value={spec.gravity} max={3} onChange={(gravity) => update({ gravity })} low="🪨" high="🌙" />}
          <LevelPicker label="Vidas" value={spec.lives} max={5} onChange={(lives) => update({ lives })} low="💔" high="❤️" />
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="h3">¿Cómo se gana?</Text>
          <Segmented
            options={[
              { value: 'puntos', label: '🎯 Puntos' },
              { value: 'tiempo', label: '⏱️ Tiempo' },
              { value: 'libre', label: '♾️ Libre' },
            ]}
            value={spec.goal.type}
            onChange={setGoalType}
          />
          {spec.goal.type === 'libre' ? (
            <Text muted>Juegas hasta quedarte sin vidas. ¡A romper tu récord!</Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(spec.goal.type === 'puntos' ? GOAL_POINTS : GOAL_SECONDS).map((v) => (
                  <Chip key={v} label={spec.goal.type === 'puntos' ? `${v} puntos` : `${v} segundos`} selected={spec.goal.value === v} onPress={() => update({ goal: { type: spec.goal.type, value: v } })} />
                ))}
              </View>
              <NumberField
                label={spec.goal.type === 'puntos' ? 'O escribe los puntos para ganar' : 'O escribe cuántos segundos aguantar'}
                value={spec.goal.value}
                min={spec.goal.type === 'puntos' ? LIMITS.goalPoints.min : LIMITS.goalSeconds.min}
                max={spec.goal.type === 'puntos' ? LIMITS.goalPoints.max : LIMITS.goalSeconds.max}
                onChangeValue={(v) => v !== null && update({ goal: { type: spec.goal.type, value: v } })}
                onBlur={() => setSpec((s) => (s ? normalizeSpec(s) : s))}
              />
            </>
          )}
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="h3">Mensajes</Text>
          <TextField label="Al empezar" value={spec.messages.start} maxLength={LIMITS.message} onChangeText={(t) => update({ messages: { ...spec.messages, start: t.slice(0, LIMITS.message) } })} />
          <TextField label="Al ganar 🏆" value={spec.messages.win} maxLength={LIMITS.message} onChangeText={(t) => update({ messages: { ...spec.messages, win: t.slice(0, LIMITS.message) } })} />
          <TextField label="Al perder" value={spec.messages.lose} maxLength={LIMITS.message} onChangeText={(t) => update({ messages: { ...spec.messages, lose: t.slice(0, LIMITS.message) } })} hint="Escribe algo amable 🙂" />
        </View>
      </Card>

      <Button label="¡Probar mi juego!" icon={Play} size="lg" onPress={tryIt} />

      <EmojiPickModal visible={!!pick} onClose={() => setPick(null)} onPick={onPicked} title={pick?.kind === 'hero' ? 'Elige a tu héroe' : 'Elige un emoji'} />
      <IdeaModal
        visible={ideaOpen}
        onClose={() => setIdeaOpen(false)}
        base={normalizeSpec(spec)}
        onResult={(r) => {
          setUndo(spec);
          update(r.spec);
        }}
      />
    </Screen>
  );
}
