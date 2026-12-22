import { router } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { Button, Card, SectionTitle, Text, useDialog, useToast } from '@/components/ui';
import { useDeleteAccount, useDeleteChild } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { useAuthApi } from '@/lib/auth';
import { unregisterPush } from '@/lib/push';

/** Adult profile: permanently delete my account (Google Play requires it inside the app). */
export function DeleteAccountCard({ childrenCount }: { childrenCount: number }) {
  const dialog = useDialog();
  const toast = useToast();
  const auth = useAuthApi();
  const remove = useDeleteAccount();

  const run = async () => {
    const ok = await dialog.confirm({
      title: '¿Eliminar tu cuenta para siempre?',
      message:
        'Se borran tu cuenta, tus mensajes y tus archivos. ' +
        (childrenCount
          ? 'También se eliminan las cuentas de tus hijos que no tengan otro adulto a cargo. '
          : '') +
        'No se puede deshacer.',
      confirmLabel: 'Sí, eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    const sure = await dialog.confirm({ title: 'Última confirmación', message: 'Tu cuenta de Pandi se eliminará ahora.', confirmLabel: 'Eliminar cuenta', tone: 'danger' });
    if (!sure) return;
    const deleteAndSignOut = async () => {
      await unregisterPush().catch(() => {});
      const r = await remove.mutateAsync();
      await auth.signOut();
      return r;
    };
    const res = await deleteAndSignOut().then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (!res.ok) {
      toast.error('No se pudo eliminar la cuenta', errorMessage(res.e));
      return;
    }
    toast.success('Cuenta eliminada', res.v.deletedChildren ? `También se eliminaron ${res.v.deletedChildren} cuenta(s) de peques.` : undefined);
    router.replace('/sign-in');
  };

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Eliminar cuenta" subtitle="Borra tu cuenta y tus datos de Pandi" />
        <Text variant="small" muted>
          Para eliminar la cuenta de un peque, entra a su ficha en el Panel → Perfil.
        </Text>
        <Button label="Eliminar mi cuenta" icon={Trash2} variant="danger" loading={remove.isPending} onPress={run} />
      </View>
    </Card>
  );
}

/** Parent → child profile: permanently delete the child's account. */
export function DeleteChildCard({ childId, name }: { childId: string; name: string }) {
  const dialog = useDialog();
  const toast = useToast();
  const remove = useDeleteChild();

  const run = async () => {
    const ok = await dialog.confirm({
      title: `¿Eliminar la cuenta de ${name}?`,
      message: 'Se borran su cuenta, sus mensajes, sus archivos y su progreso. No se puede deshacer.',
      confirmLabel: 'Sí, eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(childId);
      toast.success(`Cuenta de ${name} eliminada`);
      router.replace('/app/parent');
    } catch (e) {
      toast.error('No se pudo eliminar la cuenta', errorMessage(e));
    }
  };

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Eliminar cuenta" subtitle={`Borra la cuenta de ${name} y sus datos`} />
        <Button label={`Eliminar cuenta de ${name}`} icon={Trash2} variant="danger" loading={remove.isPending} onPress={run} />
      </View>
    </Card>
  );
}
