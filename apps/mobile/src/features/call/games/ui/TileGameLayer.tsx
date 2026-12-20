/**
 * Per-participant game overlay drawn on top of each video/avatar tile: forehead cards, hints,
 * eliminated state and the buttons other kids use on that person ("¡Lo dijo!", "Más alto"…).
 * Forehead content is hidden from its owner. Hidden observers see everything but get no buttons.
 */
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { RPS } from '../banks';
import { saidVotesNeeded, votesNeeded, type NoLoDigasData, type NumeroData, type QuienSoyData } from '../logic/forehead';
import type { PptData, QuizData } from '../logic/quiz';
import type { BastaData, MimicaData, RuletaData } from '../logic/turns';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { haptic, PopEmoji, StickerCard } from './common';

interface Props {
  api: CallGameApi;
  session: GameSession;
  /** Identity of the participant shown in this tile. */
  pid: string;
  /** Number of players currently in the call (for vote thresholds). */
  presentPlayers: number;
  compact: boolean;
}

function Forehead({ children, compact }: { children: React.ReactNode; compact: boolean }) {
  return (
    <Animated.View entering={ZoomIn.springify()} pointerEvents="none" style={{ position: 'absolute', top: compact ? 6 : 12, left: 0, right: 0, alignItems: 'center' }}>
      {children}
    </Animated.View>
  );
}

function Word({ text, compact, bg = palette.cream }: { text: string; compact: boolean; bg?: string }) {
  return (
    <StickerCard bg={bg} small={compact}>
      <Text variant={compact ? 'bodyBold' : 'h3'} color={palette.ink} numberOfLines={1}>
        {text}
      </Text>
    </StickerCard>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return (
    <Animated.View entering={FadeIn} style={{ position: 'absolute', bottom: 40, left: 6, right: 6, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
      {children}
    </Animated.View>
  );
}

function Act({ label, onPress, bg = palette.sunshine, compact }: { label: string; onPress: () => void; bg?: string; compact: boolean }) {
  return (
    <Pressable
      onPress={() => {
        haptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({
        paddingHorizontal: compact ? 8 : 12,
        paddingVertical: compact ? 5 : 8,
        borderRadius: radius.pill,
        backgroundColor: bg,
        borderWidth: 2,
        borderColor: palette.ink,
        boxShadow: pressed ? undefined : `2px 2px 0px ${palette.ink}`,
        transform: [{ translateY: pressed ? 2 : 0 }],
      })}
    >
      <Text variant={compact ? 'tiny' : 'small'} color={palette.ink}>
        {label}
      </Text>
    </Pressable>
  );
}

function Badge({ text, bg = 'rgba(0,0,0,0.6)', color = '#fff' }: { text: string; bg?: string; color?: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: bg, borderWidth: 2, borderColor: palette.ink }}>
      <Text variant="tiny" color={color}>
        {text}
      </Text>
    </View>
  );
}

export function TileGameLayer({ api, session, pid, presentPlayers, compact }: Props) {
  if (session.over || !session.players.includes(pid)) return null;
  const me = api.me;
  const self = pid === me;
  /** Can the viewer press buttons on someone else's tile? */
  const canActOnOther = !api.readOnly && api.isPlayer && !self;

  switch (session.game) {
    case 'quien-soy': {
      const d = session.data as QuienSoyData;
      const claim = d.claims[pid];
      const voted = !!me && !!claim && (claim.yes.includes(me) || claim.no.includes(me));
      const need = votesNeeded(Math.max(1, presentPlayers - 1));
      return (
        <>
          <Forehead compact={compact}>{self ? <Word text="❓ ¿Qué soy?" compact={compact} bg={palette.sunshine} /> : <Word text={d.words[pid] ?? '…'} compact={compact} />}</Forehead>
          {claim && (
            <Badge text={`🙋 ¡Dice que lo adivinó! ${claim.yes.length}/${need} 👍`} bg={palette.mint} color={palette.ink} />
          )}
          {self && !api.readOnly && (
            <Actions>
              {claim ? (
                <StickerCard small rotate={0}>
                  <Text variant="tiny" color={palette.ink}>
                    Esperando que confirmen 👍…
                  </Text>
                </StickerCard>
              ) : (
                <>
                  <Act label="🙋 ¡Lo adiviné!" onPress={() => api.act({ type: 'claim' })} bg={palette.mint} compact={compact} />
                  <Act label="Pasar 🔄" onPress={() => api.act({ type: 'skip' })} bg={palette.cream} compact={compact} />
                </>
              )}
            </Actions>
          )}
          {canActOnOther && claim && !voted && (
            <Actions>
              <Act label="👍 Sí" onPress={() => api.act({ type: 'vote', target: pid, ok: true })} bg={palette.mint} compact={compact} />
              <Act label="👎 No" onPress={() => api.act({ type: 'vote', target: pid, ok: false })} bg={palette.bubblegum} compact={compact} />
            </Actions>
          )}
        </>
      );
    }
    case 'no-lo-digas': {
      const d = session.data as NoLoDigasData;
      const out = d.out.includes(pid);
      const votes = d.votes[pid] ?? [];
      const need = saidVotesNeeded(presentPlayers);
      return (
        <>
          {out && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,18,31,0.6)', alignItems: 'center', justifyContent: 'center' }]}>
              <Animated.View entering={ZoomIn.springify()}>
                <StickerCard bg={palette.danger}>
                  <Text variant="h3" color="#fff">
                    💥 ¡Lo dijo!
                  </Text>
                  <Text variant="small" color="#fff">
                    Era: {d.words[pid]}
                  </Text>
                </StickerCard>
              </Animated.View>
            </View>
          )}
          {!out && <Forehead compact={compact}>{self ? <Word text="🤐 ¿Cuál será?" compact={compact} bg={palette.sunshine} /> : <Word text={`🚫 ${d.words[pid] ?? '…'}`} compact={compact} bg={palette.bubblegum} />}</Forehead>}
          {!out && votes.length > 0 && <Badge text={`💥 ${votes.length}/${need}`} bg={palette.danger} />}
          {canActOnOther && !out && !(me && votes.includes(me)) && (
            <Actions>
              <Act label="¡Lo dijo! 💥" onPress={() => api.act({ type: 'said', target: pid })} bg={palette.danger} compact={compact} />
            </Actions>
          )}
        </>
      );
    }
    case 'numero': {
      const d = session.data as NumeroData;
      const solved = d.solved.includes(pid);
      const hint = d.hint[pid];
      const tries = d.attempts[pid] ?? 0;
      return (
        <>
          <Forehead compact={compact}>
            {solved ? (
              <Word text={`✅ ¡Era ${d.nums[pid]}!`} compact={compact} bg={palette.mint} />
            ) : self ? (
              <Word text="🔢 ¿?" compact={compact} bg={palette.sunshine} />
            ) : (
              <Word text={String(d.nums[pid] ?? '?')} compact={compact} bg={palette.sky} />
            )}
          </Forehead>
          <Badge text={`${tries} ${tries === 1 ? 'intento' : 'intentos'}`} />
          {hint && (
            <View key={hint.n} pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <PopEmoji emoji={hint.k === 'up' ? '⬆️' : hint.k === 'down' ? '⬇️' : '✅'} size={compact ? 56 : 84} />
            </View>
          )}
          {canActOnOther && !solved && (
            <Actions>
              <Act label="⬆️ Más alto" onPress={() => api.act({ type: 'hint', target: pid, k: 'up' })} compact={compact} />
              <Act label="⬇️ Más bajo" onPress={() => api.act({ type: 'hint', target: pid, k: 'down' })} bg={palette.sky} compact={compact} />
              <Act label="✅ ¡Correcto!" onPress={() => api.act({ type: 'hint', target: pid, k: 'ok' })} bg={palette.mint} compact={compact} />
            </Actions>
          )}
        </>
      );
    }
    case 'mimica': {
      const d = session.data as MimicaData;
      const actorIsMe = d.actor === me;
      return (
        <>
          {pid === d.actor && <Badge text="🎭 Actuando" bg={palette.mint} color={palette.ink} />}
          {pid === d.lastGuesser && d.phase === 'reveal' && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <PopEmoji emoji="🎉" size={compact ? 56 : 80} />
            </View>
          )}
          {actorIsMe && !api.readOnly && pid !== d.actor && d.phase === 'acting' && (
            <Actions>
              <Act label="🙋 ¡Adivinó!" onPress={() => api.act({ type: 'guessed', by: pid })} bg={palette.mint} compact={compact} />
            </Actions>
          )}
        </>
      );
    }
    case 'emoji':
    case 'trivia': {
      const d = session.data as QuizData;
      const a = d.answers[pid];
      if (d.phase === 'q') return a ? <Badge text="✔ Respondió" bg={palette.sky} color={palette.ink} /> : <Badge text="🤔 Pensando…" />;
      const ok = a && a.i === d.item.correct;
      return (
        <>
          <Badge text={!a ? '⌛ Sin respuesta' : ok ? `✅ +${d.gained[pid] ?? 0}` : '❌'} bg={ok ? palette.mint : a ? palette.danger : 'rgba(0,0,0,0.6)'} color={ok ? palette.ink : '#fff'} />
          {ok && (d.gained[pid] ?? 0) > 0 && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <PopEmoji emoji="⭐" size={compact ? 50 : 72} />
            </View>
          )}
        </>
      );
    }
    case 'ppt': {
      const d = session.data as PptData;
      if (pid !== d.a && pid !== d.b) return <Badge text="👀 Mirando" />;
      const c = d.choices[pid];
      return (
        <>
          <Badge text={`🏅 ${d.wins[pid] ?? 0}`} bg={palette.sunshine} color={palette.ink} />
          {d.phase === 'choose' && c && <Forehead compact={compact}><Word text="🤫 ¡Listo!" compact={compact} bg={palette.mint} /></Forehead>}
          {d.phase === 'reveal' && d.last && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Animated.View entering={ZoomIn.springify()}>
                <RNText style={{ fontSize: compact ? 56 : 84 }}>{RPS[pid === d.a ? d.last.a : d.last.b]}</RNText>
              </Animated.View>
            </View>
          )}
        </>
      );
    }
    case 'ruleta': {
      const d = session.data as RuletaData;
      if (pid !== d.target || d.phase === 'idle' || d.phase === 'spinning') return null;
      const stars = Object.values(d.ratings).reduce((x, y) => x + y, 0);
      return <Badge text={d.phase === 'rating' ? `⭐ ${stars}` : '🎯 ¡Reto!'} bg={palette.grape} />;
    }
    case 'basta': {
      const d = session.data as BastaData;
      const got = d.awarded[pid] ?? 0;
      return (
        <>
          {d.phase === 'scoring' && got > 0 && <Badge text={`+${got}`} bg={palette.lime} color={palette.ink} />}
          {d.phase === 'scoring' && api.isHost && !api.readOnly && (
            <Actions>
              <Act label="−1" onPress={() => api.act({ type: 'award', target: pid, delta: -1 })} bg={palette.cream} compact={compact} />
              <Act label="+1 ✨" onPress={() => api.act({ type: 'award', target: pid, delta: 1 })} bg={palette.lime} compact={compact} />
            </Actions>
          )}
        </>
      );
    }
  }
}
