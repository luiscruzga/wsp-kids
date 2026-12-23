/**
 * Full-screen player for a Taller game: header (back, edit, sound, pause), the runner inside
 * the Arcade `FxLayer`, the pause card and the result card. Results never cover a running game:
 * the card only appears once the run is over.
 */
import { ArrowLeft, DoorOpen, Pause, Pencil, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Text, useDialog } from '@/components/ui';
import { preloadSfx } from '@/features/arcade/fx';
import { Backdrop } from '@/features/arcade/fx/anim';
import { FxLayer } from '@/features/arcade/fx/FxLayer';
import { juice } from '@/features/arcade/fx/juice';
import { newSeed } from '@/features/arcade/rng';
import { setSettings, useArcade } from '@/features/arcade/store';
import { fmt } from '@/features/arcade/ui/kit';
import { useActivity } from '@/features/presence/activity';
import { trackPlay } from '@/features/progress/track';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Runner, type RunResult } from './Runner';
import { colorOf, MECHANIC_INFO, type GameSpec } from './spec';
import { recordRun } from './store';

export function TallerPlayer({ spec, gameId, onExit, onEdit, onResult }: { spec: GameSpec; gameId?: string; onExit: () => void; onEdit?: () => void; /** a run ended (e.g. count a play of a friend's game) */ onResult?: (r: RunResult) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const reducedMotion = useReducedMotion();
  const arcade = useArcade();
  const [run, setRun] = useState(() => ({ key: 0, seed: newSeed() }));
  const [userPaused, setUserPaused] = useState(false);
  const [bgPaused, setBgPaused] = useState(false);
  const [result, setResult] = useState<{ r: RunResult; record: boolean } | null>(null);
  const startedAt = useRef(Date.now());
  useActivity({ kind: 'playing', label: 'Taller de juegos' });

  useEffect(() => {
    preloadSfx();
    const sub = AppState.addEventListener('change', (s) => setBgPaused(s !== 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    startedAt.current = Date.now();
    juice.comboReset();
  }, [run.key]);

  const again = () => {
    setResult(null);
    setUserPaused(false);
    setRun((r) => ({ key: r.key + 1, seed: newSeed() }));
  };
  const confirmExit = async () => {
    if (!result && !(await dialog.confirm({ title: '¿Salir del juego?', message: 'La partida no se guarda.', confirmLabel: 'Salir', cancelLabel: 'Seguir jugando' }))) return;
    onExit();
  };
  const onFinish = (r: RunResult) => {
    const record = gameId ? recordRun(gameId, r.score, r.stars) : false;
    trackPlay({ kind: 'arcade', gameId: 'taller', score: r.score, won: r.won, durationSec: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)), category: 'taller' });
    onResult?.(r);
    setResult({ r, record });
  };

  const sound = arcade.settings.sound && arcade.settings.haptics;
  const paused = userPaused || bgPaused || !!result;
  const tint = colorOf(spec.hero.color);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        <IconButton icon={ArrowLeft} label="Volver al Taller" size={40} onPress={confirmExit} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <View style={{ width: 36, height: 36, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 20, lineHeight: 24 }}>{spec.emoji}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="h3" numberOfLines={1}>
              {spec.title}
            </Text>
            <Text variant="tiny" muted numberOfLines={1}>
              {MECHANIC_INFO[spec.mechanic].emoji} {MECHANIC_INFO[spec.mechanic].title} · hecho en el Taller
            </Text>
          </View>
        </View>
        <IconButton icon={sound ? Volume2 : VolumeX} label={sound ? 'Silenciar sonido y vibración' : 'Activar sonido y vibración'} size={40} variant="ghost" onPress={() => setSettings({ sound: !sound, haptics: !sound })} />
        <IconButton icon={userPaused ? Play : Pause} label={userPaused ? 'Seguir' : 'Pausa'} size={40} onPress={() => setUserPaused((p) => !p)} />
      </View>

      <View style={{ flex: 1 }}>
        <FxLayer reducedMotion={reducedMotion}>
          <Backdrop reducedMotion={reducedMotion} colors={[tint, palette.sunshine, palette.sky, palette.bubblegum]} />
          <Runner key={run.key} spec={spec} seed={run.seed} paused={paused} reducedMotion={reducedMotion} onFinish={onFinish} />
        </FxLayer>

        {userPaused && !result && (
          <Animated.View entering={FadeIn.duration(150)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
            <Animated.View entering={ZoomIn.springify().damping(15).stiffness(220).mass(1)} style={{ width: '100%', maxWidth: 340, gap: 12, padding: 22, borderRadius: radius.xl, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface, boxShadow: `6px 6px 0px ${c.shadow}` }}>
              <Text style={{ fontSize: 48, lineHeight: 56 }} center>
                ⏸️
              </Text>
              <Text variant="h2" center>
                Pausa
              </Text>
              <Button label="Seguir jugando" icon={Play} size="lg" onPress={() => setUserPaused(false)} />
              <Button label="Reiniciar" icon={RotateCcw} variant="secondary" onPress={again} />
              {onEdit && <Button label="Editar el juego" icon={Pencil} variant="secondary" onPress={onEdit} />}
              <Button label="Salir" icon={DoorOpen} variant="secondary" onPress={onExit} />
            </Animated.View>
          </Animated.View>
        )}

        {result && (
          <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
            <Animated.View
              entering={reducedMotion ? undefined : ZoomIn.springify().damping(13).stiffness(220).mass(1)}
              style={{ width: '100%', maxWidth: 360, gap: 10, padding: 22, borderRadius: radius.xl, borderWidth: 2, borderColor: c.border, backgroundColor: result.r.won ? palette.sunshine : c.surface, boxShadow: `6px 6px 0px ${c.shadow}` }}
            >
              <Text style={{ fontSize: 54, lineHeight: 64 }} center>
                {result.r.won ? '🏆' : spec.emoji}
              </Text>
              <Text variant="h2" center color={result.r.won ? palette.ink : undefined}>
                {result.r.won ? '¡Ganaste!' : '¡Buen intento!'}
              </Text>
              <Text center color={result.r.won ? palette.ink : undefined}>
                {result.r.won ? spec.messages.win : spec.messages.lose}
              </Text>
              <Text center style={{ fontSize: 30, lineHeight: 38 }} accessibilityLabel={`${result.r.stars} de 3 estrellas`}>
                {'⭐'.repeat(result.r.stars)}
                <Text style={{ fontSize: 30, lineHeight: 38, opacity: 0.25 }}>{'⭐'.repeat(3 - result.r.stars)}</Text>
              </Text>
              <View style={{ alignItems: 'center' }}>
                <Text variant="hero" color={result.r.won ? palette.ink : undefined}>
                  {fmt(result.r.score)}
                </Text>
                <Text variant="small" color={result.r.won ? palette.ink : undefined} muted={!result.r.won}>
                  puntos · {fmt(result.r.caught)} atrapados · mejor combo x{result.r.bestCombo}
                </Text>
                {result.record && (
                  <Text variant="bodyBold" color={result.r.won ? palette.ink : c.primary}>
                    ¡Nuevo récord! 🎉
                  </Text>
                )}
              </View>
              <Button label="Jugar otra vez" icon={RotateCcw} size="lg" onPress={again} />
              {onEdit && <Button label="Editar el juego" icon={Pencil} variant="secondary" onPress={onEdit} />}
              <Button label="Salir" icon={DoorOpen} variant="secondary" onPress={onExit} />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </View>
  );
}
