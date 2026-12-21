/** Parent view: the child's club (read-only), who is in it and what each one added this week. */
import { View } from 'react-native';

import { Avatar, Badge, Card, EmptyState, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { useChildClub } from '@/hooks/queries';
import { formatNumber } from '@/lib/format';

import { ClubCrest } from './ui';

export function ChildClubCard({ childId, childName }: { childId: string; childName: string }) {
  const q = useChildClub(childId);
  const first = childName.split(' ')[0];
  const club = q.data?.club;
  const invites = q.data?.invites ?? [];
  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Club" subtitle={`Equipo de hasta ${q.data?.maxMembers ?? 8} amigos aprobados que suman puntos de la semana. Solo quien lo creó puede invitar, y solo a sus amistades aprobadas.`} />
        {q.isLoading ? (
          <SkeletonCard height={110} />
        ) : club ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ClubCrest emoji={club.emoji} color={club.color} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="h3" numberOfLines={1}>
                  {club.name}
                </Text>
                <Text variant="small" muted>
                  {club.memberCount} {club.memberCount === 1 ? 'integrante' : 'integrantes'} · {formatNumber(club.weekXp)} puntos esta semana
                  {club.rank ? ` · puesto ${club.rank} de ${club.clubsInLeague}` : ''}
                </Text>
              </View>
            </View>
            <View style={{ gap: 8 }}>
              {club.members.map((m) => (
                <View key={m.user.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Avatar uri={m.user.avatarUrl} name={m.user.displayName} size={32} />
                  <Text style={{ flex: 1 }} numberOfLines={1}>
                    {m.user.displayName}
                    {m.me ? ` (${first})` : ''}
                  </Text>
                  {m.role === 'owner' && <Badge label="Creó el club" tone="info" />}
                  <Text variant="small" muted>
                    {formatNumber(m.weekXp)} pts
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : invites.length ? (
          <View style={{ gap: 8 }}>
            <Text muted>{first} todavía no está en un club. Tiene estas invitaciones:</Text>
            {invites.map((i) => (
              <View key={i.club.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ClubCrest emoji={i.club.emoji} color={i.club.color} size={32} tilt={0} />
                <Text style={{ flex: 1 }} numberOfLines={1}>
                  {i.club.name}
                  {i.invitedBy ? ` · invita ${i.invitedBy.displayName}` : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState emoji="🛡️" title={`${first} no está en un club`} />
        )}
      </View>
    </Card>
  );
}
