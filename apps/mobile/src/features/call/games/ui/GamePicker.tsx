/**
 * Game picker for calls, in sections: live arena games ("Fiesta en vivo"), party games on the video tiles ("En la llamada"), arcade
 * board games played by turns ("Juegos de mesa"), and school trivia from a study pack.
 */
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { AppModal, Button, Chip, Segmented, SkeletonCard, Text } from '@/components/ui';
import { TURN_BASED_GAMES } from '@/features/arcade/turn-based';
import type { Difficulty } from '@/features/arcade/types';
import { useKidPacks, usePack } from '@/features/learn/api';
import { builtinCatalog } from '@/features/learn/content/builtin';
import { getGrade } from '@/features/learn/store';
import { GRADES, SUBJECTS, subjectMeta } from '@/features/learn/subjects';
import type { StudyPackSummary, Subject } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { playableRounds, type ColeOpts } from '../logic/cole';
import { THEMES } from '@/features/arcade/games/pinta-adivina/logic';
import type { DibujoOpts } from '../logic/dibujo';
import { TEAM_SIZES, type FiestaOpts } from '../logic/fiesta';
import { planSeats, TABLETOP, TABLETOP_IDS, type MesaOpts } from '../logic/mesa';
import { GAME_LIST } from '../registry';
import { RT_GAMES, RT_IDS, rtLayout } from '../rt/sims';
import type { GameId } from '../types';

type Step = { k: 'list' } | { k: 'mesa'; tb: string } | { k: 'cole' } | { k: 'fiesta'; rt: string } | { k: 'dibujo' };

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Starts a game; returns false when it couldn't start. */
  onPick: (id: GameId, opts?: unknown) => boolean;
  players: number;
  video: boolean;
  /** Kids present, the local kid first (seat order for board games). */
  seatOrder: string[];
  names: Record<string, string>;
  /** Open straight on a game's setup (from an Arcade card in the chat). */
  initial?: 'dibujo';
}

export function GamePicker({ visible, onClose, onPick, players, video, seatOrder, names, initial }: Props) {
  const [step, setStep] = useState<Step>({ k: 'list' });
  const [usedInitial, setUsedInitial] = useState(false);
  useEffect(() => {
    if (visible && initial && !usedInitial) {
      setUsedInitial(true);
      setStep({ k: initial });
    }
    if (!visible) setStep({ k: 'list' });
  }, [visible]);

  const title = step.k === 'fiesta' ? `${RT_GAMES[step.rt].emoji} ${RT_GAMES[step.rt].title}` : step.k === 'mesa' ? `${TURN_BASED_GAMES[step.tb].def.emoji} ${TURN_BASED_GAMES[step.tb].def.title}` : step.k === 'cole' ? '🎒 Trivia del colegio' : step.k === 'dibujo' ? '✏️ Dibuja y adivina' : '🎲 Juegos en la llamada';
  const subtitle = step.k === 'fiesta' ? 'Todos a la vez, cada uno con su control' : step.k === 'mesa' ? 'Arma la mesa y ¡a jugar!' : step.k === 'cole' ? 'Elige un tema y repasen juntos' : step.k === 'dibujo' ? 'Uno dibuja, los demás escriben. ¡Gana el más rápido!' : 'Elige uno y juega con tu pandilla';

  return (
    <AppModal visible={visible} onClose={onClose} title={title} subtitle={subtitle} maxWidth={680}>
      {step.k !== 'list' && (
        <Pressable onPress={() => setStep({ k: 'list' })} accessibilityRole="button" accessibilityLabel="Volver a los juegos" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginBottom: 8 }}>
          <ChevronLeft size={18} color={palette.tangerine} />
          <Text variant="bodyBold" color={palette.tangerine}>
            Todos los juegos
          </Text>
        </Pressable>
      )}
      {step.k === 'list' && <GameList players={players} video={video} onPick={(id) => onPick(id)} onMesa={(tb) => setStep({ k: 'mesa', tb })} onCole={() => setStep({ k: 'cole' })} onFiesta={(rt) => setStep({ k: 'fiesta', rt })} onDibujo={() => setStep({ k: 'dibujo' })} />}
      {step.k === 'dibujo' && <DibujoSetup players={players} onStart={(o) => onPick('dibujo', o)} />}
      {step.k === 'fiesta' && <FiestaSetup rt={step.rt} seatOrder={seatOrder} names={names} onStart={(o) => onPick('fiesta', o)} />}
      {step.k === 'mesa' && <MesaSetup tb={step.tb} seatOrder={seatOrder} names={names} onStart={(o) => onPick('mesa', o)} />}
      {step.k === 'cole' && <ColeSetup onStart={(o) => onPick('cole', o)} />}
    </AppModal>
  );
}

function Section({ emoji, title, hint }: { emoji: string; title: string; hint: string }) {
  return (
    <View style={{ marginTop: 6, marginBottom: 2, gap: 2 }}>
      <Text variant="h3">
        {emoji} {title}
      </Text>
      <Text variant="small" muted>
        {hint}
      </Text>
    </View>
  );
}

function StickerPress({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        borderWidth: 2,
        borderColor: c.border,
        borderRadius: radius.lg,
        backgroundColor: c.surface,
        padding: 12,
        gap: 8,
        boxShadow: pressed ? `1px 1px 0px ${c.shadow}` : `4px 4px 0px ${c.shadow}`,
        transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }],
      })}
    >
      {children}
    </Pressable>
  );
}

/** Same sticker look without being a button (for cards that contain their own buttons). */
function StickerCardBox({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return <View style={{ borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, backgroundColor: c.surface, padding: 12, gap: 8, boxShadow: `4px 4px 0px ${c.shadow}` }}>{children}</View>;
}

function Icon({ emoji, color, size = 54 }: { emoji: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ fontSize: size * 0.55, lineHeight: size * 0.68 }}>{emoji}</RNText>
    </View>
  );
}

function GameList({ players, video, onPick, onMesa, onCole, onFiesta, onDibujo }: { players: number; video: boolean; onPick: (id: GameId) => void; onMesa: (tb: string) => void; onCole: () => void; onFiesta: (rt: string) => void; onDibujo: () => void }) {
  const [open, setOpen] = useState<GameId | null>(null);
  return (
    <View style={{ gap: 12 }}>
      <Section emoji="🎒" title="Trivia del colegio" hint="Preguntas de tus materias. ¡Todos responden a la vez!" />
      <Animated.View entering={FadeInDown.springify()}>
        <StickerPress onPress={onCole} label="Trivia del colegio">
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon emoji="🎒" color={palette.mint} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="h3">Trivia del colegio</Text>
              <Text variant="small" muted>
                Matemáticas, lenguaje, inglés, historia, ciencias… o lo que te cargaron tus papás 📚
              </Text>
            </View>
            <Text variant="h2">›</Text>
          </View>
        </StickerPress>
      </Animated.View>

      <Section emoji="✏️" title="Dibuja y adivina" hint="Uno dibuja en su teléfono y el resto escribe la respuesta. ¡Gana el primero!" />
      <Animated.View entering={FadeInDown.delay(30).springify()}>
        <StickerPress onPress={onDibujo} label="Dibuja y adivina">
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon emoji="✏️" color={palette.sky} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="h3">Dibuja y adivina</Text>
              <Text variant="small" muted>
                Animales, comida, cosas… ¿quién la escribe primero? 🏆
              </Text>
            </View>
            <Text variant="h2">›</Text>
          </View>
        </StickerPress>
      </Animated.View>

      <Section emoji="🕹️" title="Fiesta en vivo" hint="Acción todos a la vez, hasta 8 amigos. Cada uno mueve su personaje desde su teléfono." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {RT_IDS.map((rt, i) => {
          const g = RT_GAMES[rt];
          return (
            <Animated.View key={rt} entering={FadeInDown.delay(i * 35).springify()} style={{ flexGrow: 1, flexBasis: 200 }}>
              <StickerPress onPress={() => onFiesta(rt)} label={g.title}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Icon emoji={g.emoji} color={g.color} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="h3">{g.title}</Text>
                    <Text variant="tiny" muted>
                      {g.teams ? 'Por equipos · hasta 8' : 'Hasta 4 a la vez'}
                    </Text>
                  </View>
                </View>
              </StickerPress>
            </Animated.View>
          );
        })}
      </View>

      <Section emoji="🎲" title="Juegos de mesa" hint="Por turnos, cada uno desde su teléfono. Si faltan jugadores, juega Pandi Bot." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {TABLETOP_IDS.map((tb, i) => {
          const def = TURN_BASED_GAMES[tb].def;
          const g = TABLETOP[tb];
          return (
            <Animated.View key={tb} entering={FadeInDown.delay(i * 35).springify()} style={{ flexGrow: 1, flexBasis: 190 }}>
              <StickerPress onPress={() => onMesa(tb)} label={def.title}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Icon emoji={def.emoji} color={def.color} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold" numberOfLines={1}>
                      {def.title}
                    </Text>
                    <Text variant="tiny" muted>
                      {g.minPlayers === g.maxPlayers ? `${g.maxPlayers} jugadores` : `${Math.max(2, g.minPlayers)} a ${g.maxPlayers} jugadores`}
                    </Text>
                  </View>
                </View>
                <Text variant="small" muted numberOfLines={2}>
                  {def.tagline}
                </Text>
              </StickerPress>
            </Animated.View>
          );
        })}
      </View>

      <Section emoji="🎉" title="En la llamada" hint="Juegos de fiesta sobre los videos: ¡se juegan hablando!" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {GAME_LIST.map((g, i) => {
          const enough = players >= g.minPlayers;
          const expanded = open === g.id;
          return (
            <Animated.View key={g.id} entering={FadeInDown.delay(i * 35).springify()} style={{ flexGrow: 1, flexBasis: 260 }}>
              <StickerCardBox>
                <Pressable onPress={() => setOpen(expanded ? null : g.id)} accessibilityRole="button" accessibilityLabel={`${g.title}: ver reglas`} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Icon emoji={g.emoji} color={g.color} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="h3">{g.title}</Text>
                    <Text variant="tiny" muted>
                      {g.minPlayers <= 1 ? '1 o más' : `${g.minPlayers}+ jugadores`}
                      {!video && !g.voiceOk ? ' · mejor con video' : ''}
                    </Text>
                  </View>
                </Pressable>
                <Text variant="small" muted>
                  {g.blurb}
                </Text>
                {expanded && (
                  <View style={{ gap: 4 }}>
                    {g.rules.map((r) => (
                      <Text key={r} variant="small">
                        • {r}
                      </Text>
                    ))}
                  </View>
                )}
                <Button label={enough ? '¡Jugar!' : `Faltan ${g.minPlayers - players} 👀`} size="sm" variant={enough ? 'primary' : 'secondary'} disabled={!enough} onPress={() => onPick(g.id)} />
              </StickerCardBox>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const DIFFS: { value: Difficulty; label: string }[] = [
  { value: 'facil', label: 'Fácil' },
  { value: 'normal', label: 'Normal' },
  { value: 'dificil', label: 'Difícil' },
];

function MesaSetup({ tb, seatOrder, names, onStart }: { tb: string; seatOrder: string[]; names: Record<string, string>; onStart: (o: MesaOpts) => void }) {
  const entry = TURN_BASED_GAMES[tb];
  const g = TABLETOP[tb];
  const kidsMax = Math.min(seatOrder.length, g.maxPlayers);
  const [bots, setBots] = useState(() => Math.max(0, Math.max(2, g.minPlayers) - seatOrder.length));
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [variant, setVariant] = useState<string | undefined>(entry.def.variants?.default);
  const plan = planSeats(tb, seatOrder.length, bots);
  const seated = seatOrder.slice(0, plan.kids);
  const watching = seatOrder.length - plan.kids;
  const botOptions = Array.from({ length: g.maxPlayers - kidsMax + 1 }, (_, i) => i).filter((n) => kidsMax + n >= g.minPlayers);

  return (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      <Text variant="small" muted>
        {entry.def.tagline}
      </Text>
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">En la mesa</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {seated.map((id, i) => (
            <Chip key={id} label={i === 0 ? `🙋 ${names[id] ?? 'Tú'} (tú)` : `🙂 ${names[id] ?? 'Amigo'}`} color={palette.sunshine} />
          ))}
          {Array.from({ length: plan.bots }, (_, i) => (
            <Chip key={`bot-${i}`} label="🤖 Pandi Bot" color={palette.sky} />
          ))}
        </View>
        {watching > 0 && (
          <Text variant="small" muted>
            👀 {watching === 1 ? '1 amigo mira' : `${watching} amigos miran`} (máximo {g.maxPlayers} jugadores). Pueden entrar si sale alguien.
          </Text>
        )}
      </View>
      {botOptions.length > 1 && (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">Bots</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {botOptions.map((n) => (
              <Chip key={n} label={n === 0 ? 'Sin bots' : `🤖 ${n}`} selected={plan.bots === n} onPress={() => setBots(n)} />
            ))}
          </View>
        </View>
      )}
      {plan.bots > 0 && (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">Pandi Bot juega…</Text>
          <Segmented options={DIFFS} value={difficulty} onChange={setDifficulty} />
        </View>
      )}
      {entry.def.variants && (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">{entry.def.variants.label}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {entry.def.variants.options.map((o) => (
              <Chip key={o.value} label={o.label} selected={variant === o.value} onPress={() => setVariant(o.value)} />
            ))}
          </View>
        </View>
      )}
      <View style={{ gap: 4 }}>
        {entry.def.rules.slice(0, 3).map((r) => (
          <Text key={r} variant="small" muted>
            • {r}
          </Text>
        ))}
      </View>
      <Button label="¡A jugar! 🎲" size="lg" full onPress={() => onStart({ tb, bots: plan.bots, difficulty, variant, names, seat: seatOrder })} />
    </Animated.View>
  );
}

const ROUND_OPTIONS = [
  { value: 1, label: '1 ronda' },
  { value: 3, label: '3 rondas' },
  { value: 5, label: '5 rondas' },
];
const SIZE_LABEL: Record<string, string> = { '2': '2 contra 2', '3': '3 contra 3', '4': '4 contra 4', '3x2': '3 equipos de 2' };

function FiestaSetup({ rt, seatOrder, names, onStart }: { rt: string; seatOrder: string[]; names: Record<string, string>; onStart: (o: FiestaOpts) => void }) {
  const g = RT_GAMES[rt];
  const [rounds, setRounds] = useState(3);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [size, setSize] = useState('2');
  const seated = seatOrder.slice(0, g.maxKids);
  const watching = seatOrder.length - seated.length;
  const layout = rtLayout(rt, seated.length, size);
  const bots = layout.seats - seated.length;
  return (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      <Text variant="small" muted>
        {g.blurb}
      </Text>
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">Juegan</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {seated.map((id, i) => (
            <Chip key={id} label={i === 0 ? `🙋 ${names[id] ?? 'Tú'} (tú)` : `🙂 ${names[id] ?? 'Amigo'}`} color={palette.sunshine} />
          ))}
          {Array.from({ length: bots }, (_, i) => (
            <Chip key={`bot-${i}`} label="🤖 Pandi Bot" color={palette.sky} />
          ))}
        </View>
        {watching > 0 && (
          <Text variant="small" muted>
            👀 {watching === 1 ? '1 amigo mira' : `${watching} amigos miran`} (máximo {g.maxKids} a la vez).
          </Text>
        )}
      </View>
      {g.teams && (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">Tamaño de los equipos</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {TEAM_SIZES.filter((v) => (v === '3x2' ? seated.length <= 6 : true)).map((v) => (
              <Chip key={v} label={SIZE_LABEL[v]} selected={size === v} onPress={() => setSize(v)} />
            ))}
          </View>
          <Text variant="small" muted>
            Antes de partir, cada uno elige su equipo.
          </Text>
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">Rondas</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ROUND_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} selected={rounds === o.value} onPress={() => setRounds(o.value)} />
          ))}
        </View>
      </View>
      {bots > 0 && (
        <View style={{ gap: 6 }}>
          <Text variant="bodyBold">Pandi Bot juega…</Text>
          <Segmented options={DIFFS} value={difficulty} onChange={setDifficulty} />
        </View>
      )}
      <View style={{ gap: 4 }}>
        {g.rules.map((r) => (
          <Text key={r} variant="small" muted>
            • {r}
          </Text>
        ))}
      </View>
      <Button label="¡A jugar! 🕹️" size="lg" full onPress={() => onStart({ rt, rounds, difficulty, size, seat: seatOrder })} />
    </Animated.View>
  );
}

const COLE_SUBJECTS = SUBJECTS.filter((s) => s.id !== 'otro');

function ColeSetup({ onStart }: { onStart: (o: ColeOpts) => boolean }) {
  const [grade, setGrade] = useState(3);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getGrade()
      .then((g) => {
        if (alive && g) setGrade(g);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const mine = useKidPacks();
  const loaded = usePack(chosen ?? undefined);

  // Start as soon as the chosen pack is loaded.
  useEffect(() => {
    const p = loaded.data?.pack;
    if (!chosen || !p || p.id !== chosen) return;
    const rounds = playableRounds(p);
    const ok =
      rounds >= 3 &&
      onStart({ pack: { id: p.id, title: p.title, emoji: p.theme?.emoji ?? subjectMeta(p.subject).emoji, color: p.theme?.color ?? subjectMeta(p.subject).color, subject: p.subject, grade: p.grade ?? '' }, source: p });
    setFailed(!ok);
    setChosen(null);
  }, [loaded.data, chosen, onStart]);
  useEffect(() => {
    if (loaded.isError) {
      setFailed(true);
      setChosen(null);
    }
  }, [loaded.isError]);

  const assigned = (mine.data ?? []).filter((p) => p.status === 'published' && (!subject || p.subject === subject));
  const builtins = builtinCatalog(grade, subject);

  const row = (p: StudyPackSummary, i: number, tag?: string) => {
    const sm = subjectMeta(p.subject);
    const busy = chosen === p.id;
    return (
      <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 10) * 30)}>
        <StickerPress
          onPress={() => {
            setFailed(false);
            setChosen(p.id);
          }}
          label={p.title}
        >
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon emoji={p.theme?.emoji ?? sm.emoji} color={p.theme?.color ?? sm.color} size={40} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyBold" numberOfLines={1}>
                {p.title}
              </Text>
              <Text variant="tiny" muted numberOfLines={1}>
                {sm.emoji} {sm.label}
                {p.grade ? ` · ${p.grade}` : ''}
                {tag ? ` · ${tag}` : ''}
              </Text>
            </View>
            {busy ? <Text variant="small" muted>Cargando…</Text> : <Text variant="bodyBold" color={palette.tangerine}>Jugar ›</Text>}
          </View>
        </StickerPress>
      </Animated.View>
    );
  };

  return (
    <View style={{ gap: 12 }}>
      {failed && (
        <View style={{ padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine }}>
          <Text variant="small" color={palette.ink}>
            Ese tema no tiene suficientes preguntas para jugar en grupo (o no se pudo abrir). ¡Prueba con otro! 🙂
          </Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip label="Todas" selected={!subject} onPress={() => setSubject(null)} />
        {COLE_SUBJECTS.map((s) => (
          <Chip key={s.id} label={`${s.emoji} ${s.label}`} selected={subject === s.id} color={subject === s.id ? s.color : undefined} onPress={() => setSubject(s.id)} />
        ))}
      </View>

      {mine.isLoading ? (
        <SkeletonCard height={64} />
      ) : assigned.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text variant="bodyBold">📚 Lo que te cargaron tus papás</Text>
          {assigned.map((p, i) => row(p, i, `${p.questionCount} preguntas`))}
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text variant="bodyBold">🐼 Repaso Pandi</Text>
          <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
            {GRADES.map((g) => (
              <Chip key={g} small label={`${g}°`} selected={grade === g} onPress={() => setGrade(g)} />
            ))}
          </View>
        </View>
        {builtins.length === 0 ? (
          <Text variant="small" muted>
            No hay temas de esta materia para {grade}° básico. ¡Prueba otro curso!
          </Text>
        ) : (
          builtins.map((p, i) => row(p, i))
        )}
      </View>
    </View>
  );
}

function DibujoSetup({ players, onStart }: { players: number; onStart: (o: DibujoOpts) => void }) {
  const [theme, setTheme] = useState('mezcla');
  const enough = players >= 2;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text variant="bodyBold">Tema de las palabras</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.entries(THEMES).map(([id, t]) => (
            <Chip key={id} label={t.label} selected={theme === id} onPress={() => setTheme(id)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 4 }}>
        {['A uno le toca una palabra secreta y la dibuja', 'Los demás escriben lo que creen que es', 'El primero que acierta gana 2 puntos y quien dibujó, 1', `Cada uno dibuja ${players <= 3 ? 'dos veces' : 'una vez'}`].map((r) => (
          <Text key={r} variant="small">
            • {r}
          </Text>
        ))}
      </View>
      <Button label={enough ? '¡A dibujar! ✏️' : 'Falta 1 amigo 👀'} disabled={!enough} onPress={() => onStart({ theme })} />
    </View>
  );
}
