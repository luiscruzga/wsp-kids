import { View } from 'react-native';

import { RadialGauge } from '@/components/charts';
import { Card, Screen, SkeletonCard, Text } from '@/components/ui';
import { useScreenTime } from '@/features/screen-time/api';
import { KidTaskList, RequestTimeCard } from '@/features/screen-time/KidTime';
import { useRemainingSeconds } from '@/features/screen-time/ScreenTimeGuard';
import { KidDuties } from '@/features/school/KidDuties';
import { formatCountdown, formatDuration } from '@/lib/format';
import { palette } from '@/theme/tokens';

export default function MyTime() {
  const st = useScreenTime();
  const remaining = useRemainingSeconds();
  const s = st.data;
  const total = s ? s.limitMinutes + s.bonusMinutes : 0;

  return (
    <Screen title="Mi tiempo" subtitle="Cuánto te queda hoy y cómo ganar más" maxWidth={760}>
      {st.isLoading ? (
        <SkeletonCard />
      ) : !s || s.limitMinutes === 0 ? (
        <Card tint={palette.mint}>
          <Text variant="h3" color={palette.ink}>
            Hoy no tienes límite de tiempo 🎉
          </Text>
          <Text color={palette.ink2}>Igual recuerda descansar los ojos y moverte un poco.</Text>
        </Card>
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <RadialGauge value={Math.round(s.usedSeconds / 60)} max={Math.max(total, 1)} label="usados" color={palette.tangerine} warnAbove={0.85} />
            <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
              <Text variant="small" muted>
                Te queda
              </Text>
              <Text style={{ fontSize: 44, lineHeight: 52, fontFamily: 'BricolageGrotesque_800ExtraBold', fontVariant: ['tabular-nums'] }}>{formatCountdown(remaining ?? s.remainingSeconds ?? 0)}</Text>
              <Text variant="small" muted>
                Límite {formatDuration(s.limitMinutes)}
                {s.bonusMinutes ? ` + ${formatDuration(s.bonusMinutes)} ganados ⭐` : ''}
              </Text>
            </View>
          </View>
        </Card>
      )}
      {!!s && s.limitMinutes > 0 && <RequestTimeCard status={s} />}
      <KidDuties />
      <Text variant="h2">Misiones ⭐</Text>
      <Text muted>Haz las tareas que te pongan tus papás y gana más minutos.</Text>
      <KidTaskList tasks={s?.tasks ?? []} />
    </Screen>
  );
}
