import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Copy, KeyRound, LogOut, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { Avatar, Badge, Button, Skeleton, Text, useDialog, useToast } from '@/components/ui';
import { del, post, useGuardians } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';

interface Invite {
  code: string;
  expiresAt: string;
}

/** Code generator for letting another adult follow a child (shared by the profile card and the "just created" step). */
export function ShareCode({ childId, childName }: { childId: string; childName: string }) {
  const toast = useToast();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    try {
      setInvite(await post<Invite>(`/v1/parent/children/${childId}/coparent-invite`));
    } catch (e) {
      toast.error('No se pudo generar', errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  if (!invite) return <Button label="Generar código para otro adulto" icon={KeyRound} variant="secondary" onPress={generate} loading={loading} />;

  const message = `Te invito a acompañar a ${childName} en Pandi. Entra con tu cuenta de adulto, ve al Panel → "Unirme con un código" y escribe: ${invite.code} (vence el ${formatDateTime(invite.expiresAt)}).`;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Text variant="h1" selectable>
          {invite.code}
        </Text>
        <Button
          label="Copiar"
          icon={Copy}
          size="sm"
          variant="secondary"
          onPress={async () => {
            await Clipboard.setStringAsync(invite.code);
            toast.success('Código copiado');
          }}
        />
        <Button
          label="Enviar"
          icon={Share2}
          size="sm"
          variant="secondary"
          onPress={async () => {
            try {
              await Share.share({ message });
            } catch {
              await Clipboard.setStringAsync(message);
              toast.success('Invitación copiada', 'Pégala en un mensaje para el otro adulto.');
            }
          }}
        />
      </View>
      <Text variant="small" muted>
        Sirve una vez y vence el {formatDateTime(invite.expiresAt)}. El otro adulto lo escribe en su Panel → “Unirme con un código”.
      </Text>
    </View>
  );
}

/** Who follows this child, plus sharing and leaving. */
export function GuardiansPanel({ childId, childName }: { childId: string; childName: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const dialog = useDialog();
  const guardians = useGuardians(childId);
  const items = guardians.data ?? [];

  const leave = async () => {
    const ok = await dialog.confirm({
      title: `¿Dejar de acompañar a ${childName}?`,
      message: 'Ya no verás sus alertas, salas ni controles. Los otros adultos lo siguen acompañando y pueden volver a invitarte.',
      confirmLabel: 'Dejar de acompañar',
      tone: 'warning',
    });
    if (!ok) return;
    try {
      await del(`/v1/parent/children/${childId}/guardians/me`);
      await qc.invalidateQueries({ queryKey: ['parent'] });
      toast.success(`Ya no acompañas a ${childName}`);
      router.replace('/app/parent');
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {guardians.isLoading ? (
        <Skeleton height={48} />
      ) : (
        <View style={{ gap: 10 }}>
          {items.map((g) => (
            <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar uri={g.avatarUrl} name={g.displayName} size={40} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyBold">{g.displayName}</Text>
                <Text variant="small" muted>
                  Desde el {formatDate(g.since)}
                </Text>
              </View>
              {g.isMe && <Badge label="Tú" tone="info" />}
            </View>
          ))}
        </View>
      )}
      <ShareCode childId={childId} childName={childName} />
      {items.length > 1 && items.some((g) => g.isMe) && <Button label="Dejar de acompañar" icon={LogOut} variant="ghost" size="sm" onPress={leave} />}
    </View>
  );
}
