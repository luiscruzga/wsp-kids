import { Pressable, View } from 'react-native';

import { AppModal, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { BUZZ_STYLES, type BuzzStyleId } from './buzz-styles';

/** Pick a "zumbido": the classic shake or something thrown at the other screen. */
export function BuzzPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (id: BuzzStyleId) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <AppModal visible={visible} onClose={onClose} title="Zumbidos 📳" subtitle="Elige qué lanzarle a la pantalla" maxWidth={560}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {BUZZ_STYLES.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => {
              onPick(s.id);
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel={s.label}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              width: 112,
              borderRadius: radius.md,
              borderWidth: 2,
              borderColor: c.border,
              backgroundColor: c.surface,
              overflow: 'hidden',
              boxShadow: hovered ? `3px 3px 0px ${c.shadow}` : undefined,
              transform: [{ scale: pressed ? 0.94 : 1 }, { rotate: hovered ? '-2deg' : '0deg' }],
            })}
          >
            <View style={{ height: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: s.color, borderBottomWidth: 2, borderColor: c.border }}>
              <Text style={{ fontSize: 34, lineHeight: 42 }}>{s.emoji}</Text>
            </View>
            <View style={{ padding: 8 }}>
              <Text variant="small" center numberOfLines={1}>
                {s.label}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      <Text variant="tiny" muted center>
        Máximo 1 cada 30 segundos y 10 por hora.
      </Text>
    </AppModal>
  );
}
