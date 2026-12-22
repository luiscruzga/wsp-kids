/** "Desafíos": 3 daily + 5 weekly challenges with progress, claim and one reroll per day. */
import { RefreshCw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Button, Card, SectionTitle, SkeletonCard, Text, useDialog, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { Challenge } from '@/lib/api-types';
import { formatCountdown, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useChallenges, useClaimChallenge, useRerollChallenge } from '../api';
import { ChestModal } from '../ChestModal';
import { useLevel } from '../track';
import { XpBar } from '../ui';

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const until = (iso: string, now: number) => Math.max(0, (new Date(iso).getTime() - now) / 1000);
function countdown(sec: number) {
  if (sec >= 86_400) {
    const d = Math.floor(sec / 86_400);
    return `${d} ${d === 1 ? 'día' : 'días'} y ${Math.floor((sec % 86_400) / 3600)} h`;
  }
  return formatCountdown(sec);
}

export function ChallengesTab() {
  const q = useChallenges();
  const lvl = useLevel();
  const now = useNow();
  const [chests, setChests] = useState<string[] | null>(null);
  const data = q.data;

  useEffect(() => {
    // new day/week: refresh when the countdown hits zero
    if (data && (until(data.dayResetsAt, now) <= 0 || until(data.weekResetsAt, now) <= 0)) void q.refetch();
  }, [data, now, q]);

  if (q.isLoading || !data) return <SkeletonCard height={260} />;
  return (
    <View style={{ gap: 18 }}>
      <Card tint={palette.tangerine}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 40 }}>🎯</Text>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text variant="h3" color={palette.ink}>
              ¡Cumple desafíos y gana XP y cofres!
            </Text>
            <Text variant="small" color={palette.ink}>
              🔥 Racha: {data.streak} {data.streak === 1 ? 'día' : 'días'} · {data.canReroll ? 'Puedes cambiar 1 desafío hoy 🔄' : 'Ya cambiaste un desafío hoy'}
            </Text>
          </View>
          {(lvl.summary?.chestIds.length ?? 0) > 0 && <Button label={`Abrir cofres (${lvl.summary!.chestIds.length})`} variant="sunshine" size="sm" onPress={() => setChests(lvl.summary!.chestIds)} />}
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <SectionTitle title="☀️ Desafíos de hoy" subtitle={`Se renuevan en ${countdown(until(data.dayResetsAt, now))} · ¡completa los 3 para un cofre extra!`} />
        {data.daily.map((c, i) => (
          <ChallengeCard key={c.id} c={c} index={i} canReroll={data.canReroll} onChest={(id) => setChests([id])} />
        ))}
      </View>
      <View style={{ gap: 10 }}>
        <SectionTitle title="📅 Desafíos de la semana" subtitle={`Terminan en ${countdown(until(data.weekResetsAt, now))} · cada uno trae un cofre 🎁`} />
        {data.weekly.map((c, i) => (
          <ChallengeCard key={c.id} c={c} index={i} canReroll={data.canReroll} onChest={(id) => setChests([id])} />
        ))}
      </View>
      <Text variant="tiny" muted center>
        Los cofres traen premios para tu perfil y tu avatar. Son gratis: en Pandi nada se compra. 💛
      </Text>
      <ChestModal chestIds={chests ?? []} visible={!!chests} onClose={() => setChests(null)} />
    </View>
  );
}

function ChallengeCard({ c, index, canReroll, onChest }: { c: Challenge; index: number; canReroll: boolean; onChest: (id: string) => void }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const claim = useClaimChallenge();
  const reroll = useRerollChallenge();
  const dialog = useDialog();
  const toast = useToast();
  const tint = c.claimed ? theme.colors.surfaceAlt : c.completed ? palette.mint : theme.colors.surface;

  const onClaim = async () => {
    const r = await claim.mutateAsync(c.id).catch((e: unknown) => {
      toast.error('No se pudo reclamar', errorMessage(e));
      return null;
    });
    if (!r) return;
    toast.success(`¡+${r.xp.gained} XP! ⚡`, r.sweep ? '¡Completaste todos los desafíos de hoy! Ganaste un cofre 🎁' : r.chestId ? '¡Y un cofre sorpresa! 🎁' : undefined);
    if (r.chestId) onChest(r.chestId);
  };
  const onReroll = async () => {
    const ok = await dialog.confirm({ title: '¿Cambiar este desafío?', message: 'Solo puedes cambiar uno al día. Te daremos otro distinto 🔄', confirmLabel: 'Cambiar', cancelLabel: 'Mejor no' });
    if (!ok) return;
    try {
      await reroll.mutateAsync(c.id);
      toast.success('¡Nuevo desafío! 🎲');
    } catch (e) {
      toast.error('No se pudo cambiar', errorMessage(e));
    }
  };

  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.delay(index * 60)}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: tint,
          boxShadow: c.completed && !c.claimed ? `4px 4px 0px ${theme.colors.shadow}` : undefined,
          opacity: c.claimed ? 0.75 : 1,
        }}
      >
        <View style={{ width: 48, height: 48, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: c.period === 'weekly' ? palette.grape : palette.sunshine, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 26 }}>{c.claimed ? '✅' : c.emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyBold" color={c.completed && !c.claimed ? palette.ink : theme.colors.text}>
            {c.text}
          </Text>
          <XpBar value={c.progress} max={c.target} color={c.completed ? palette.sunshine : palette.sky} height={14} />
          <Text variant="tiny" color={c.completed && !c.claimed ? palette.ink2 : theme.colors.textMuted}>
            {formatNumber(c.progress)} / {formatNumber(c.target)} · +{c.xp} XP{c.chest ? ' + 🎁' : ''}
          </Text>
        </View>
        <View style={{ gap: 6, alignItems: 'flex-end' }}>
          {c.completed && !c.claimed ? (
            <Animated.View entering={reduced ? undefined : ZoomIn.springify()}>
              <Button label="Reclamar" variant="sunshine" size="sm" loading={claim.isPending} onPress={onClaim} />
            </Animated.View>
          ) : c.claimed ? (
            <Text variant="tiny" muted>
              ¡Listo!
            </Text>
          ) : canReroll ? (
            <Button icon={RefreshCw} label="Cambiar" variant="ghost" size="sm" loading={reroll.isPending} onPress={onReroll} accessibilityLabel={`Cambiar desafío: ${c.text}`} />
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
}
