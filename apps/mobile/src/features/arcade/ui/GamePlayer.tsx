/**
 * Full-screen player for one game: header (back, rules, sound, restart, pause), setup
 * sheet, pause overlay, results + records and saved-game resume.
 */
import { router } from 'expo-router';
import { ArrowLeft, CircleHelp, DoorOpen, Pause, Play, RotateCcw, Users, Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppModal, Button, IconButton, PandiLoader, Text, useDialog } from '@/components/ui';
import { trackPlay } from '@/features/progress/track';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { fx, makeGameFx, preloadSfx } from '../fx';
import { Backdrop, IdlePaused } from '../fx/anim';
import { FxLayer } from '../fx/FxLayer';
import { juice } from '../fx/juice';
import { newSeed } from '../rng';
import { loadSave, recordResult, setSettings, statKey, useArcade, writeSave } from '../store';
import type { GameDef, GameResult, GameSetup } from '../types';
import { ResultOverlay } from './ResultOverlay';
import { MODE_LABEL, SetupSheet } from './SetupSheet';

interface SavedGame {
  setup: GameSetup;
  state: unknown;
}

export function GamePlayer({ def, continueSaved }: { def: GameDef; continueSaved?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const reducedMotion = useReducedMotion();
  const store = useArcade();
  const narrow = useWindowDimensions().width < 430;

  const [setup, setSetup] = useState<GameSetup | null>(null);
  const [resume, setResume] = useState<unknown>(undefined);
  const [runKey, setRunKey] = useState(0);
  const [booting, setBooting] = useState(true);
  const [setupOpen, setSetupOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [bgPaused, setBgPaused] = useState(false);
  const [result, setResult] = useState<{ r: GameResult; record: boolean } | null>(null);
  const hasSave = !!def.savable && !!store.saved[def.id];

  const paused = userPaused || rulesOpen || setupOpen || bgPaused || !!result;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (continueSaved && def.savable) {
        const saved = await loadSave<SavedGame>(def.id);
        if (alive && saved?.setup) {
          setSetup(saved.setup);
          setResume(saved.state);
          setBooting(false);
          return;
        }
      }
      if (alive) {
        setBooting(false);
        setSetupOpen(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [def, continueSaved]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setBgPaused(s !== 'active'));
    return () => sub.remove();
  }, []);

  const exit = () => (router.canGoBack() ? router.back() : router.replace('/app/arcade' as never));

  const startedAt = useRef(Date.now());
  const gameFx = useMemo(() => (setup ? makeGameFx(def, setup) : fx), [def, setup]);
  useEffect(() => {
    preloadSfx();
  }, []);
  useEffect(() => {
    startedAt.current = Date.now();
    juice.comboReset();
  }, [runKey]);

  const start = (s: GameSetup) => {
    if (def.savable) writeSave(def.id, null);
    setSetup(s);
    setResume(undefined);
    setResult(null);
    setUserPaused(false);
    setSetupOpen(false);
    setRunKey((k) => k + 1);
  };

  const continueGame = async () => {
    const saved = await loadSave<SavedGame>(def.id);
    if (!saved?.setup) return;
    setSetup(saved.setup);
    setResume(saved.state);
    setResult(null);
    setUserPaused(false);
    setSetupOpen(false);
    setRunKey((k) => k + 1);
  };

  const again = () => setup && start({ ...setup, seed: newSeed() });

  const inProgress = !!setup && !result;

  const confirmRestart = async () => {
    if (inProgress && !(await dialog.confirm({ title: '¿Empezar de nuevo?', message: 'Se borra la partida que estás jugando.', confirmLabel: 'Sí, de nuevo', cancelLabel: 'Seguir jugando' }))) return;
    again();
  };

  const confirmExit = async () => {
    if (inProgress && !def.savable && !(await dialog.confirm({ title: '¿Salir del juego?', message: 'La partida no se guarda.', confirmLabel: 'Salir', cancelLabel: 'Seguir jugando' }))) return;
    exit();
  };

  const onFinish = (r: GameResult) => {
    if (!setup) return;
    const record = recordResult(def.id, statKey(setup.difficulty, setup.variant), r, def.scoring);
    const humans = setup.players.filter((p) => !p.cpu).length;
    trackPlay({
      kind: humans > 1 ? 'party' : 'arcade',
      gameId: def.id,
      score: r.score,
      won: r.won,
      durationSec: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
      category: def.category,
    });
    if (r.won || record) gameFx.win();
    else fx.play('lose', { volume: 0.7 });
    setResult({ r, record });
  };

  const onSave = (state: unknown | null) => {
    if (!def.savable || !setup) return;
    writeSave(def.id, state === null ? null : ({ setup, state } satisfies SavedGame));
  };

  const sound = store.settings.sound && store.settings.haptics;
  const Game = def.component;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        <IconButton icon={ArrowLeft} label="Volver al Arcade" size={40} onPress={confirmExit} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <View style={{ width: 36, height: 36, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: def.color, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 20, lineHeight: 24 }}>{def.emoji}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="h3" numberOfLines={1}>
              {def.title}
            </Text>
            {setup && (
              <Text variant="tiny" muted numberOfLines={1}>
                {MODE_LABEL[setup.mode]}
                {setup.players.length > 1 ? ` · ${setup.players.map((p) => p.emoji).join(' ')}` : ''}
              </Text>
            )}
          </View>
        </View>
        <IconButton icon={CircleHelp} label="Cómo se juega" size={40} variant="ghost" onPress={() => setRulesOpen(true)} />
        <IconButton icon={sound ? Volume2 : VolumeX} label={sound ? 'Silenciar sonido y vibración' : 'Activar sonido y vibración'} size={40} variant="ghost" onPress={() => setSettings({ sound: !sound, haptics: !sound })} />
        {setup && !narrow && <IconButton icon={RotateCcw} label="Reiniciar" size={40} variant="ghost" onPress={confirmRestart} />}
        {setup && <IconButton icon={userPaused ? Play : Pause} label={userPaused ? 'Seguir' : 'Pausa'} size={40} onPress={() => setUserPaused((p) => !p)} />}
      </View>

      <View style={{ flex: 1 }}>
        {booting ? (
          <PandiLoader />
        ) : setup ? (
          <FxLayer reducedMotion={reducedMotion}>
            {!def.arena && <Backdrop reducedMotion={reducedMotion} colors={[def.color, palette.sunshine, palette.sky, palette.bubblegum]} />}
            <IdlePaused.Provider value={paused}>
              <Game key={runKey} setup={setup} resume={resume} onSave={onSave} onFinish={onFinish} paused={paused} fx={gameFx} reducedMotion={reducedMotion} />
            </IdlePaused.Provider>
          </FxLayer>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
            <Text style={{ fontSize: 72, lineHeight: 84 }}>{def.emoji}</Text>
            <Text variant="h2" center>
              {def.title}
            </Text>
            <Text muted center style={{ maxWidth: 360 }}>
              {def.tagline}
            </Text>
            <Button label="Elegir jugadores" icon={Users} onPress={() => setSetupOpen(true)} />
          </View>
        )}

        {userPaused && !result && (
          <Animated.View entering={FadeIn.duration(150)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
            <Animated.View
              entering={ZoomIn.springify().damping(15).stiffness(220).mass(1)}
              style={{ width: '100%', maxWidth: 340, gap: 12, padding: 22, borderRadius: radius.xl, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface, boxShadow: `6px 6px 0px ${c.shadow}` }}
            >
              <Text style={{ fontSize: 48, lineHeight: 56 }} center>
                ⏸️
              </Text>
              <Text variant="h2" center>
                Pausa
              </Text>
              <Button label="Seguir jugando" icon={Play} size="lg" onPress={() => setUserPaused(false)} />
              <Button label="Reiniciar" icon={RotateCcw} variant="secondary" onPress={again} />
              <Button label="Salir" icon={DoorOpen} variant="secondary" onPress={exit} />
            </Animated.View>
          </Animated.View>
        )}

        {result && setup && (
          <ResultOverlay
            def={def}
            setup={setup}
            result={result.r}
            record={result.record}
            reducedMotion={reducedMotion}
            onAgain={again}
            onSetup={() => {
              setResult(null);
              setSetupOpen(true);
            }}
            onExit={exit}
          />
        )}
      </View>

      <SetupSheet def={def} visible={setupOpen} onClose={() => (setup ? setSetupOpen(false) : exit())} onStart={start} hasSave={hasSave} onContinue={continueGame} />

      <AppModal visible={rulesOpen} onClose={() => setRulesOpen(false)} title={`Cómo se juega ${def.emoji}`} subtitle={def.title} maxWidth={460}>
        {def.rules.map((r, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.border, backgroundColor: def.color, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="tiny" color={palette.ink}>
                {i + 1}
              </Text>
            </View>
            <Text style={{ flex: 1 }}>{r}</Text>
          </View>
        ))}
        <Button label="¡Entendido!" onPress={() => setRulesOpen(false)} />
      </AppModal>
    </View>
  );
}
