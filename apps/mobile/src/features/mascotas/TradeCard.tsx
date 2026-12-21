/** One pet swap: who gives what, and how far along the approvals are. */
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, Card, Text } from '@/components/ui';
import type { Pet, PetTrade, User } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { PetView, RarityTag } from './parts';

function Side({ user, pet, label }: { user: User | null; pet: Pet | null; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, alignItems: 'center', gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Avatar uri={user?.avatarUrl} name={user?.displayName ?? '?'} size={26} />
        <Text variant="small" numberOfLines={1}>
          {user?.displayName ?? 'Alguien'} {label}
        </Text>
      </View>
      {pet ? <PetView species={pet.species} size={72} /> : <Text style={{ fontSize: 40, lineHeight: 72 }}>🐾</Text>}
      <Text variant="bodyBold" numberOfLines={1}>
        {pet ? pet.name || pet.speciesName : 'Ya no está'}
      </Text>
      {pet ? <RarityTag rarity={pet.rarity} small /> : null}
    </View>
  );
}

export function tradeStatusLabel(t: PetTrade): { label: string; tone: 'neutral' | 'danger' | 'success' | 'warning' | 'info' } {
  if (t.status === 'done') return { label: '¡Intercambio hecho!', tone: 'success' };
  if (t.status === 'rejected') return { label: 'No se hizo', tone: 'danger' };
  if (t.status === 'cancelled') return { label: 'Cancelado', tone: 'neutral' };
  if (!t.toKidOk) return { label: `Esperando a ${t.to?.displayName ?? 'tu amigo'}`, tone: 'info' };
  return { label: 'Esperando a los papás', tone: 'warning' };
}

export function TradeCard({ trade, children, adult }: { trade: PetTrade; children?: ReactNode; adult?: boolean }) {
  const { theme } = useTheme();
  const st = tradeStatusLabel(trade);
  return (
    <Card lift={3}>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Side user={trade.from} pet={trade.offer} label="da" />
          <Text variant="h2" color={theme.colors.textMuted}>
            ⇄
          </Text>
          <Side user={trade.to} pet={trade.want} label="da" />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
          <Badge label={st.label} tone={st.tone} />
          {trade.status === 'pending' && trade.toKidOk ? (
            <>
              <Badge label={`${adult ? 'Familia de' : 'Papás de'} ${trade.from?.displayName ?? ''}: ${trade.fromParentOk ? '✅' : '⏳'}`} />
              <Badge label={`${adult ? 'Familia de' : 'Papás de'} ${trade.to?.displayName ?? ''}: ${trade.toParentOk ? '✅' : '⏳'}`} />
            </>
          ) : null}
          <Text variant="tiny" muted>
            {formatDateTime(trade.createdAt)}
          </Text>
        </View>
        {children ? <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>{children}</View> : null}
      </View>
    </Card>
  );
}
