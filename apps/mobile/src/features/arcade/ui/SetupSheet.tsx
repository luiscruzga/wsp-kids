/** "¿Quién juega?": mode, players (name + emoji + color), difficulty and variant. */
import { History, Play } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Chip, Segmented, Text, TextField } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { cpuPlayer, defaultPlayers, PLAYER_COLORS, PLAYER_EMOJIS } from '../players';
import { newSeed } from '../rng';
import { loadLast, savePlayers, saveLast, useArcade } from '../store';
import type { Difficulty, GameDef, GameMode, GameSetup, PlayerProfile } from '../types';

export const MODE_LABEL: Record<GameMode, string> = {
  solo: 'Solo',
  'vs-cpu': 'Contra la compu',
  turnos: 'Por turnos',
  'local-multi': 'Fiesta local',
};
const MODE_HINT: Record<GameMode, string> = {
  solo: 'Juegas tú solito.',
  'vs-cpu': 'Juegas contra Pandi Bot 🤖.',
  turnos: 'Se van pasando el teléfono por turnos.',
  'local-multi': 'Todos a la vez en la misma pantalla. Los puestos vacíos los juega un bot 🤖.',
};
const DIFFS: { value: Difficulty; label: string }[] = [
  { value: 'facil', label: 'Fácil 🐣' },
  { value: 'normal', label: 'Normal 🙂' },
  { value: 'dificil', label: 'Difícil 🔥' },
];

function next<T>(list: readonly T[], cur: T): T {
  return list[(list.indexOf(cur) + 1) % list.length];
}

function PlayerRow({ index, player, onChange }: { index: number; player: PlayerProfile; onChange: (p: PlayerProfile) => void }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Cambiar emoji de ${player.name}`}
        onPress={() => onChange({ ...player, emoji: next(PLAYER_EMOJIS, player.emoji as (typeof PLAYER_EMOJIS)[number]) })}
        style={({ pressed }) => ({
          width: 52,
          height: 52,
          borderRadius: radius.md,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: player.color,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: pressed ? 0.92 : 1 }],
          boxShadow: `3px 3px 0px ${theme.colors.shadow}`,
        })}
      >
        <Text style={{ fontSize: 28, lineHeight: 34 }}>{player.emoji}</Text>
      </Pressable>
      <View style={{ flex: 1 }}>
        <TextField type="name" value={player.name} onChangeText={(name) => onChange({ ...player, name })} maxLength={12} placeholder={`Jugador ${index + 1}`} accessibilityLabel={`Nombre del jugador ${index + 1}`} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Cambiar color de ${player.name}`}
        onPress={() => onChange({ ...player, color: next(PLAYER_COLORS, player.color as (typeof PLAYER_COLORS)[number]) })}
        style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: player.color }}
      />
    </View>
  );
}

export function SetupSheet({
  def,
  visible,
  onClose,
  onStart,
  onContinue,
  hasSave,
}: {
  def: GameDef;
  visible: boolean;
  onClose: () => void;
  onStart: (setup: GameSetup) => void;
  onContinue?: () => void;
  hasSave?: boolean;
}) {
  const me = useMe();
  const store = useArcade();
  const [mode, setMode] = useState<GameMode>(def.modes[0]);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [variant, setVariant] = useState<string | undefined>(def.variants?.default);
  const [extra, setExtra] = useState<Record<string, string>>(() => Object.fromEntries((def.options ?? []).map((o) => [o.id, o.default])));
  const [count, setCount] = useState(2);
  const [people, setPeople] = useState<PlayerProfile[]>(() => defaultPlayers());
  const [loaded, setLoaded] = useState(false);

  // Restore saved profiles / last choices once.
  useEffect(() => {
    if (!store.loaded || loaded) return;
    setLoaded(true);
    const first = me.data?.displayName?.split(' ')[0]?.slice(0, 12);
    const base = store.players ?? defaultPlayers(first);
    // player 1 is always whoever is signed in (siblings may share the device and its saved player list)
    setPeople(base.map((p, i) => (i === 0 && first ? { ...p, name: first } : p)));
    loadLast(def.id).then((last) => {
      if (!last) return;
      if (def.modes.includes(last.mode as GameMode)) setMode(last.mode as GameMode);
      if (DIFFS.some((d) => d.value === last.difficulty)) setDifficulty(last.difficulty as Difficulty);
      if (last.variant && def.variants?.options.some((o) => o.value === last.variant)) setVariant(last.variant);
      if (last.count) setCount(last.count);
      if (last.extra && def.options) {
        const saved = last.extra;
        setExtra((cur) => ({ ...cur, ...Object.fromEntries(def.options!.filter((o) => o.options.some((x) => x.value === saved[o.id])).map((o) => [o.id, saved[o.id]])) }));
      }
    });
  }, [store.loaded, store.players, loaded, me.data, def]);

  const maxP = def.maxPlayers;
  const humanCounts =
    mode === 'turnos' ? range(Math.max(2, def.minPlayers), maxP) : mode === 'local-multi' ? range(1, Math.min(4, maxP)) : mode === 'vs-cpu' ? range(1, Math.max(1, maxP - 1)) : [];
  const n = humanCounts.length ? clamp(count, humanCounts[0], humanCounts[humanCounts.length - 1]) : 1;
  const humans = mode === 'turnos' || mode === 'local-multi' ? n : 1;
  const showDifficulty = def.difficulty === 'bots' ? mode === 'vs-cpu' : def.difficulty ?? (def.modes.includes('vs-cpu') || def.modes.includes('local-multi'));
  // In 'turnos' the difficulty only matters for games without a CPU mode (e.g. lives in Adivina la palabra).
  const needsDifficulty = showDifficulty && (mode !== 'turnos' || !def.modes.includes('vs-cpu'));

  const start = () => {
    const humansList = people.slice(0, humans).map((p, i) => ({ ...p, name: p.name.trim() || `Jugador ${i + 1}`, cpu: false }));
    let players: PlayerProfile[] = humansList;
    if (mode === 'vs-cpu') {
      const taken = new Set(humansList.map((p) => p.color));
      players = [
        ...humansList,
        ...Array.from({ length: n }, (_, i) => {
          const color = PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[i + 1];
          taken.add(color);
          return cpuPlayer(i, color);
        }),
      ];
    }
    savePlayers(people);
    saveLast(def.id, { mode, difficulty, variant, count: n, extra: def.options ? extra : undefined });
    onStart({ mode, players, difficulty, variant, extra: def.options ? extra : undefined, seed: newSeed() });
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="¿Quién juega?"
      subtitle={`${def.emoji} ${def.title}`}
      maxWidth={500}
      footer={
        <>
          {hasSave && onContinue && <Button label="Continuar partida" icon={History} variant="secondary" onPress={onContinue} />}
          <Button label="¡A jugar!" icon={Play} onPress={start} />
        </>
      }
    >
      {def.modes.length > 1 && (
        <View style={{ gap: 6 }}>
          <Segmented options={def.modes.map((m) => ({ value: m, label: MODE_LABEL[m] }))} value={mode} onChange={setMode} />
          <Text variant="small" muted>
            {MODE_HINT[mode]}
          </Text>
        </View>
      )}

      {humanCounts.length > 1 && (
        <View style={{ gap: 6 }}>
          <Text variant="small">{mode === 'vs-cpu' ? 'Rivales de la compu' : mode === 'local-multi' ? 'Jugadores en este teléfono' : 'Jugadores'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {humanCounts.map((c) => (
              <Chip key={c} label={mode === 'vs-cpu' ? `${c} 🤖` : `${c} ${c === 1 ? 'jugador' : 'jugadores'}`} selected={n === c} onPress={() => setCount(c)} />
            ))}
          </View>
        </View>
      )}

      <View style={{ gap: 10 }}>
        {people.slice(0, humans).map((p, i) => (
          <PlayerRow key={i} index={i} player={p} onChange={(np) => setPeople((list) => list.map((x, j) => (j === i ? np : x)))} />
        ))}
        {mode === 'local-multi' && def.options && (
          <Text variant="small" muted>
            Los puestos que falten los juegan bots 🤖
          </Text>
        )}
        {mode === 'local-multi' && !def.options && humans < 4 && (
          <Text variant="small" muted>
            + {4 - humans} {4 - humans === 1 ? 'bot' : 'bots'} 🤖 para completar la fiesta
          </Text>
        )}
      </View>

      {needsDifficulty && (
        <View style={{ gap: 6 }}>
          <Text variant="small">Dificultad</Text>
          <Segmented options={DIFFS} value={difficulty} onChange={setDifficulty} />
        </View>
      )}

      {def.options?.map((opt) => (
        <View key={opt.id} style={{ gap: 6 }}>
          <Text variant="small">{opt.label}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {opt.options.map((o) => (
              <Chip key={o.value} label={o.label} selected={extra[opt.id] === o.value} onPress={() => setExtra((e) => ({ ...e, [opt.id]: o.value }))} color={extra[opt.id] === o.value ? palette.sunshine : undefined} />
            ))}
          </View>
          {opt.hint ? (
            <Text variant="small" muted>
              {opt.hint}
            </Text>
          ) : null}
        </View>
      ))}

      {def.variants && (
        <View style={{ gap: 6 }}>
          <Text variant="small">{def.variants.label}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {def.variants.options.map((o) => (
              <Chip key={o.value} label={o.label} selected={variant === o.value} onPress={() => setVariant(o.value)} color={variant === o.value ? palette.sunshine : undefined} />
            ))}
          </View>
        </View>
      )}
    </AppModal>
  );
}

function range(a: number, b: number) {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}
function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
