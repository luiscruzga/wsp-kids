import { router } from 'expo-router';
import { Gamepad2, ShieldBan, Users } from 'lucide-react-native';
import { View } from 'react-native';

import { Donut, StackedBars, StatTile } from '@/components/charts';
import { Button, Card, Screen, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { useAdminStats } from '@/hooks/queries';
import { CATEGORY_LABEL } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { palette } from '@/theme/tokens';

export default function AdminHome() {
  const stats = useAdminStats();
  const s = stats.data;
  return (
    <Screen title="Administración" subtitle="Salud general de Pandi" refreshing={stats.isRefetching} onRefresh={() => void stats.refetch()}>
      {!s ? (
        <View style={{ gap: 14 }}>
          <SkeletonCard height={110} />
          <SkeletonCard height={260} />
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            <StatTile emoji="👨‍👩‍👧" label={`Usuarios · ${formatNumber(s.users.parents)} adultos / ${formatNumber(s.users.children)} peques`} value={formatNumber(s.users.total)} tint={palette.sky} />
            <StatTile emoji="💬" label="Mensajes hoy" value={formatNumber(s.messagesToday)} tint={palette.sunshine} />
            <StatTile emoji="⚑" label="Marcados hoy" value={formatNumber(s.flaggedToday)} tint={palette.tangerine} />
            <StatTile emoji="🏠" label="Salas activas (7 días)" value={formatNumber(s.activeRooms)} tint={palette.mint} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flexGrow: 2, flexBasis: 460 }}>
              <SectionTitle title="Últimos 30 días" subtitle="Mensajes y marcados por día" />
              <StackedBars data={s.perDay.map((p) => ({ date: p.date, a: p.messages, b: p.flagged }))} />
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 300 }}>
              <SectionTitle title="Alertas por categoría" />
              {s.byCategory.length ? <Donut data={s.byCategory.map((b) => ({ label: CATEGORY_LABEL[b.category] ?? b.category, value: b.count }))} centerLabel="TOTAL" /> : <Text muted>Sin alertas.</Text>}
            </Card>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Button label="Usuarios y roles" icon={Users} variant="secondary" onPress={() => router.push('/app/admin/users')} />
            <Button label="Catálogo de juegos" icon={Gamepad2} variant="secondary" onPress={() => router.push('/app/admin/games')} />
            <Button label="Palabras moderadas" icon={ShieldBan} variant="secondary" onPress={() => router.push('/app/admin/terms')} />
          </View>
        </>
      )}
    </Screen>
  );
}
