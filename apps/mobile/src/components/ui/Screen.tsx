import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { RefreshControl, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { IconButton } from './Button';
import { Text } from './Text';

export interface ScreenProps {
  title?: string;
  subtitle?: string;
  back?: boolean | string;
  actions?: ReactNode;
  children: ReactNode;
  /** Scrollable + keyboard aware (forms). Set false for screens managing their own lists. */
  scroll?: boolean;
  maxWidth?: number;
  contentStyle?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Top safe-area padding (false when the parent layout already handles it). */
  safeTop?: boolean;
  headerLeft?: ReactNode;
}

/**
 * Every screen goes through here: respects the status bar / notch (edge-to-edge),
 * keeps focused inputs above the keyboard and centers content on wide screens.
 */
export function Screen({
  title,
  subtitle,
  back,
  actions,
  children,
  scroll = true,
  maxWidth = 1100,
  contentStyle,
  refreshing,
  onRefresh,
  safeTop = true,
  headerLeft,
}: ScreenProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const { width } = useWindowDimensions();
  // On phones the header actions get their own row so the title is never truncated.
  const stackActions = !!actions && width < 600;
  const actionsRow = actions && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>{actions}</View>;

  const header = (title || back || actions) && (
    <View style={{ width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {back && (
        <IconButton
          icon={ArrowLeft}
          label="Volver"
          size={42}
          onPress={() => (typeof back === 'string' ? router.replace(back as any) : router.canGoBack() ? router.back() : router.replace('/app'))}
        />
      )}
      {headerLeft}
      <View style={{ flex: 1 }}>
        {title && (
          <Text variant="h1" numberOfLines={2}>
            {title}
          </Text>
        )}
        {subtitle && (
          <Text muted numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
      {!stackActions && actionsRow}
    </View>
    {stackActions && actionsRow}
    </View>
  );

  const inner = [{ width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: 16, gap: 16 } as ViewStyle, contentStyle];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: safeTop ? insets.top : 0 }}>
      {header}
      {scroll ? (
        <KeyboardAwareScrollView
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingTop: 8 }}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.colors.primary} /> : undefined}
        >
          <View style={inner}>{children}</View>
        </KeyboardAwareScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner, { paddingHorizontal: 0 }]}>{children}</View>
      )}
    </View>
  );
}
