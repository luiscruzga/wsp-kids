import { Redirect } from 'expo-router';

import { EmptyState, PandiLoader, Button } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { ApiError } from '@/lib/api';
import { useAuthApi } from '@/lib/auth';

export default function AppHome() {
  const me = useMe();
  const auth = useAuthApi();
  if (me.isLoading) return <PandiLoader fullscreen />;
  if (me.error instanceof ApiError && me.error.status === 401)
    return (
      <EmptyState
        emoji="🔑"
        title="No pudimos abrir tu cuenta"
        message="Tu sesión no es válida en Pandi. Sal y vuelve a ingresar; si sigue pasando, avísale a la administración."
        action={<Button label="Salir" onPress={auth.signOut} />}
      />
    );
  if (me.error || !me.data)
    return (
      <EmptyState
        emoji="🔌"
        title="No pudimos conectar"
        message="Revisa tu conexión y vuelve a intentar."
        action={<Button label="Reintentar" onPress={() => me.refetch()} />}
      />
    );
  if (me.data.status === 'suspended')
    return <EmptyState emoji="⏸️" title="Cuenta pausada" message="Habla con la administración de Pandi." action={<Button label="Salir" onPress={auth.signOut} />} />;
  if (me.data.role === 'child') return <Redirect href="/app/chats" />;
  if (me.data.role === 'admin') return <Redirect href="/app/admin" />;
  return <Redirect href="/app/parent" />;
}
