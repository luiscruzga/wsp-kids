/**
 * Applies what the kid's adults paused:
 * - App: a full-screen panel covers everything; only the family chats and calls and SOS work.
 * - Games: leaves any game screen (the menu hides them too).
 * - Chats: a call in a chat that just got paused ends; the chat itself shows why (app/chats/[id]).
 * Leaving the screen, instead of only covering it, stops whatever was running there (sound, mic, camera).
 */
import { router, usePathname, type Href } from 'expo-router';
import { LogOut } from 'lucide-react-native';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, useDialog, useToast } from '@/components/ui';
import { FamilyCard } from '@/features/family/FamilyCard';
import { SosButton } from '@/features/SosButton';
import { useMe, useRoom } from '@/hooks/queries';
import { useAuthApi } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { GAME_PATHS, useKidBlocks } from './useKidBlocks';

function AppPaused() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const auth = useAuthApi();
  const dialog = useDialog();
  const signOut = async () => {
    if (!(await dialog.confirm({ title: '¿Cerrar sesión?', confirmLabel: 'Salir', tone: 'warning' }))) return;
    await auth.signOut();
    router.replace('/sign-in');
  };
  return (
    <Animated.View entering={FadeIn.duration(300)} style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.bg, zIndex: 2100 }]}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32, paddingHorizontal: 18, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 76, lineHeight: 90 }}>⏸️</Text>
          <Text variant="h1" center>
            Pandi está en pausa
          </Text>
          <Text muted center>
            Tus papás pausaron la app por ahora. Cuando la activen, todo te estará esperando aquí 💛
          </Text>
        </View>
        <FamilyCard />
        <View style={{ alignItems: 'center', gap: 6, paddingTop: 8 }}>
          <Text variant="small" muted>
            ¿Necesitas ayuda? Este botón siempre funciona:
          </Text>
          <SosButton />
        </View>
        <Button label="Cerrar sesión" icon={LogOut} variant="ghost" onPress={signOut} />
      </ScrollView>
    </Animated.View>
  );
}

export function BlockGuard() {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const blocks = useKidBlocks();
  const path = usePathname();
  const toast = useToast();
  const match = /^\/app\/(chats|call)\/([^/]+)/.exec(path);
  const roomId = isKid && match && match[2] !== 'new' ? match[2] : undefined;
  const room = useRoom(roomId);
  const inFamily = !!roomId && !!room.data?.family;

  let target: string | null = null;
  // (a room still loading may be the family's: the panel covers it meanwhile)
  if (blocks.app) target = path === '/app/chats' || (roomId && (inFamily || !room.data)) ? null : '/app/chats';
  else if (blocks.games && GAME_PATHS.test(path)) target = '/app/learn';
  else if (match?.[1] === 'call' && room.data?.blocked) target = `/app/chats/${roomId}`;

  const leavingGame = target === '/app/learn';
  useEffect(() => {
    if (!target) return;
    router.replace(target as Href);
    if (leavingGame) toast.show({ title: 'Los juegos están en pausa ⏸️', message: 'Tus papás los pausaron por ahora. ¡Puedes aprender jugando!', tone: 'info' });
  }, [target, leavingGame, toast]);

  return blocks.app && !inFamily ? <AppPaused /> : null;
}
