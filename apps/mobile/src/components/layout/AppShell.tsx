import { router, usePathname } from 'expo-router';
import { LogOut, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo, Wordmark } from '@/components/brand';
import { Avatar, Text, useDialog } from '@/components/ui';
import { useMe, useSync } from '@/hooks/queries';
import { useAuthApi } from '@/lib/auth';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { breakpoints, motion, radius } from '@/theme/tokens';
import { isActive, navFor, type NavItem } from './nav';

const FULL_SCREEN = [/^\/app\/chats\/[^/]+$/, /^\/app\/call\//, /^\/app\/parent\/watch\//, /^\/app\/quick-share/];

export function ThemeToggle({ size = 42 }: { size?: number }) {
  const { name, toggleTheme, theme } = useTheme();
  const Icon = name === 'dark' ? Sun : Moon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      onPress={(e) => {
        const { pageX, pageY } = e.nativeEvent;
        toggleTheme({ x: pageX, y: pageY });
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: name === 'dark' ? '#3B3752' : '#FFE39A',
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ rotate: pressed ? '-20deg' : '0deg' }, { scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon size={size * 0.46} color={name === 'dark' ? '#FFC83D' : '#1E1B2E'} strokeWidth={2.5} />
    </Pressable>
  );
}

function SidebarItem({ item, active, collapsed, badge }: { item: NavItem; active: boolean; collapsed: boolean; badge?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={() => router.navigate(item.href as any)}
      accessibilityRole="link"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      style={({ hovered, pressed }: any) => [
        styles.sideItem,
        {
          justifyContent: collapsed ? 'center' : 'flex-start',
          backgroundColor: active ? c.primary : hovered || pressed ? c.surfaceAlt : 'transparent',
          borderColor: active ? c.border : 'transparent',
          boxShadow: active ? `3px 3px 0px ${c.shadow}` : undefined,
        },
      ]}
    >
      <item.icon size={21} color={active ? c.onPrimary : c.text} strokeWidth={2.4} />
      {!collapsed && (
        <Text variant="bodyBold" color={active ? c.onPrimary : c.text} style={{ flex: 1 }} numberOfLines={1}>
          {item.label}
        </Text>
      )}
      {!!badge && (
        <View style={[styles.dot, collapsed && { position: 'absolute', top: 4, right: 6 }, { backgroundColor: c.danger, borderColor: c.border }]}>
          <Text variant="tiny" color="#fff">
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const me = useMe();
  const auth = useAuthApi();
  const dialog = useDialog();
  const sync = useSync(!!me.data);
  const [collapsed, setCollapsed] = useState(false);
  const wide = width >= breakpoints.tablet + 132;
  const items = navFor(me.data?.role);
  const fullScreen = FULL_SCREEN.some((r) => r.test(path));

  useEffect(() => {
    prefs.get('sidebarCollapsed').then((v) => setCollapsed(v === 'true'));
  }, []);
  useEffect(() => {
    // auto-collapse on medium screens
    if (wide && width < breakpoints.desktop) setCollapsed(true);
  }, [wide, width]);

  const sideStyle = useAnimatedStyle(() => ({ width: withSpring(collapsed ? 84 : 248, motion.spring) }));
  const badges: Record<string, number | undefined> = {
    '/app/chats': sync.data?.unreadMessages,
    '/app/notifications': sync.data?.unreadNotifications,
    '/app/parent/alerts': sync.data?.unreadAlerts,
  };

  const signOut = async () => {
    if (await dialog.confirm({ title: '¿Cerrar sesión?', message: 'Tendrás que volver a ingresar con tu cuenta.', confirmLabel: 'Salir', tone: 'warning' })) {
      await auth.signOut();
      router.replace('/sign-in');
    }
  };

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        <Animated.View style={[styles.sidebar, { borderRightColor: c.border, backgroundColor: c.surface, paddingTop: insets.top + 16 }, sideStyle]}>
          <View style={{ flexDirection: collapsed ? 'column' : 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14 }}>
            <Pressable onPress={() => router.navigate('/app')} accessibilityLabel="Inicio de Pandi">
              {collapsed ? <Logo size={44} animated /> : <Wordmark height={40} tone={theme.name === 'dark' ? 'cream' : 'ink'} />}
            </Pressable>
            <Pressable
              onPress={() => {
                setCollapsed(!collapsed);
                prefs.set('sidebarCollapsed', String(!collapsed));
              }}
              accessibilityRole="button"
              accessibilityLabel={collapsed ? 'Expandir menú' : 'Colapsar menú'}
              style={({ hovered }: any) => [styles.collapseBtn, { backgroundColor: hovered ? c.surfaceAlt : 'transparent' }]}
            >
              {collapsed ? <PanelLeftOpen size={20} color={c.textMuted} /> : <PanelLeftClose size={20} color={c.textMuted} />}
            </Pressable>
          </View>
          <View style={{ gap: 6, paddingHorizontal: 14, marginTop: 22, flex: 1 }}>
            {items.map((it) => (
              <SidebarItem key={it.href} item={it} active={isActive(it, path)} collapsed={collapsed} badge={badges[it.href]} />
            ))}
          </View>
          <View style={{ padding: 14, gap: 10, borderTopWidth: 2, borderTopColor: c.borderSoft, alignItems: collapsed ? 'center' : 'stretch' }}>
            <View style={{ flexDirection: collapsed ? 'column' : 'row', gap: 8, alignItems: 'center' }}>
              <ThemeToggle />
              <Pressable onPress={signOut} accessibilityRole="button" accessibilityLabel="Cerrar sesión" style={({ hovered }: any) => [styles.collapseBtn, { borderWidth: 2, borderColor: c.border, width: 42, height: 42, backgroundColor: hovered ? c.surfaceAlt : c.surface }]}>
                <LogOut size={19} color={c.text} />
              </Pressable>
            </View>
            {me.data && (
              <Pressable onPress={() => router.navigate('/app/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLabel="Mi perfil">
                <Avatar uri={me.data.avatarUrl} name={me.data.displayName} size={40} />
                {!collapsed && (
                  <Animated.View entering={FadeIn} style={{ flex: 1 }}>
                    <Text variant="bodyBold" numberOfLines={1}>
                      {me.data.displayName}
                    </Text>
                    <Text variant="small" muted>
                      {me.data.role === 'child' ? 'Peque' : me.data.role === 'admin' ? 'Administración' : 'Mamá / Papá'}
                    </Text>
                  </Animated.View>
                )}
              </Pressable>
            )}
          </View>
        </Animated.View>
        <Animated.View layout={LinearTransition} style={{ flex: 1 }}>
          {children}
        </Animated.View>
      </View>
    );
  }

  const primary = items.filter((i) => i.primary).slice(0, 5);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1 }}>{children}</View>
      {!fullScreen && (
        <View style={[styles.tabbar, { paddingBottom: Math.max(insets.bottom, 8), backgroundColor: c.surface, borderTopColor: c.border }]}>
          {primary.map((it) => {
            const active = isActive(it, path);
            const badge = badges[it.href];
            return (
              <Pressable key={it.href} onPress={() => router.navigate(it.href as any)} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={it.label} style={styles.tab}>
                <TabPill active={active}>
                  <it.icon size={22} color={active ? c.onPrimary : c.text} strokeWidth={2.4} />
                  {!!badge && <View style={[styles.tabBadge, { backgroundColor: c.danger, borderColor: c.surface }]} />}
                </TabPill>
                <Text variant="tiny" color={active ? c.text : c.textMuted}>
                  {it.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

function TabPill({ active, children }: { active: boolean; children: ReactNode }) {
  const { theme } = useTheme();
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: withSpring(active ? -2 : 0, motion.spring) }, { scale: withSpring(active ? 1.04 : 1, motion.spring) }] }));
  return (
    <Animated.View
      style={[
        styles.pill,
        { backgroundColor: active ? theme.colors.primary : 'transparent', borderColor: active ? theme.colors.border : 'transparent', boxShadow: active ? `2px 2px 0px ${theme.colors.shadow}` : undefined },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sidebar: { borderRightWidth: 2, paddingBottom: 8, overflow: 'hidden' },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 2 },
  collapseBtn: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  dot: { minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tabbar: { flexDirection: 'row', borderTopWidth: 2, paddingTop: 8, paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  pill: { width: 54, height: 34, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tabBadge: { position: 'absolute', top: 2, right: 10, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
