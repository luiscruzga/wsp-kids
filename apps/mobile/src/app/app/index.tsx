import { Redirect } from 'expo-router';

import { EmptyState, PandiLoader, Button } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { useAuthApi } from '@/lib/auth';

export default function AppHome() {
  const me = useMe();
  const auth = useAuthApi();
  if (me.isLoading) return <PandiLoader fullscreen />;
  if (me.error || !me.data)
    return (
      <EmptyState
        emoji="🔌"
        title="No pudimos conectar"
        message="Revisa que la API esté corriendo y vuelve a intentar."
        action={<Button label="Reintentar" onPress={() => me.refetch()} />}
      />
    );
  if (me.data.status === 'suspended')
    return <EmptyState emoji="⏸️" title="Cuenta pausada" message="Habla con la administración de Pandi." action={<Button label="Salir" onPress={auth.signOut} />} />;
  if (me.data.role === 'child') return <Redirect href="/app/chats" />;
  if (me.data.role === 'admin') return <Redirect href="/app/admin" />;
  return <Redirect href="/app/parent" />;
}
