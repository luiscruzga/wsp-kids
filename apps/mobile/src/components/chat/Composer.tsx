import { Camera, Gamepad2, ImagePlus, Plus, SendHorizontal, Smile, X } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, Text } from '@/components/ui';
import type { Game } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion, radius } from '@/theme/tokens';
import { GamePicker, StickerPicker } from './Pickers';

export function Composer({
  onSendText,
  onSendSticker,
  onSendGame,
  onPickImage,
  canImages,
  disabledReason,
}: {
  onSendText: (t: string) => void;
  onSendSticker: (s: string) => void;
  onSendGame: (g: Game) => void;
  onPickImage: (camera: boolean) => void;
  canImages: boolean;
  disabledReason?: string | null;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [games, setGames] = useState(false);
  const canSend = text.trim().length > 0;
  const sendStyle = useAnimatedStyle(() => ({ transform: [{ scale: withSpring(canSend ? 1 : 0.85, motion.spring) }, { rotate: withSpring(canSend ? '0deg' : '-25deg', motion.spring) }] }));

  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSendText(t);
    setText('');
  };

  if (disabledReason) {
    return (
      <View style={{ padding: 14, paddingBottom: Math.max(insets.bottom, 14), borderTopWidth: 2, borderTopColor: c.border, backgroundColor: c.surfaceAlt }}>
        <Text center variant="bodyBold">
          {disabledReason}
        </Text>
      </View>
    );
  }

  const action = (label: string, Icon: typeof Camera, color: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={() => {
        setMenu(false);
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ alignItems: 'center', gap: 6, transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <View style={{ width: 56, height: 56, borderRadius: radius.md, backgroundColor: color, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center', boxShadow: `3px 3px 0px ${c.shadow}` }}>
        <Icon size={24} color="#1E1B2E" strokeWidth={2.4} />
      </View>
      <Text variant="small">{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ borderTopWidth: 2, borderTopColor: c.border, backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 8) }}>
      {menu && (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: c.borderSoft }}>
          {canImages && action('Galería', ImagePlus, '#4DA8FF', () => onPickImage(false))}
          {canImages && Platform.OS !== 'web' && action('Cámara', Camera, '#2EC4A6', () => onPickImage(true))}
          {action('Juego', Gamepad2, '#FFC83D', () => setGames(true))}
          {action('Sticker', Smile, '#FF7AA8', () => setStickers(true))}
        </Animated.View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8 }}>
        <IconButton icon={menu ? X : Plus} label={menu ? 'Cerrar opciones' : 'Más opciones'} onPress={() => setMenu(!menu)} size={46} />
        <View style={{ flex: 1, borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, backgroundColor: c.bg, minHeight: 46, justifyContent: 'center', paddingHorizontal: 14 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Escribe algo amable…"
            placeholderTextColor={c.textMuted}
            multiline
            maxLength={1000}
            inputMode="text"
            autoCapitalize="sentences"
            enterKeyHint="send"
            submitBehavior={Platform.OS === 'web' ? 'submit' : 'newline'}
            onSubmitEditing={Platform.OS === 'web' ? send : undefined}
            onKeyPress={(e: any) => {
              if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                e.preventDefault?.();
                send();
              }
            }}
            style={{ color: c.text, fontFamily: fonts.bodySemi, fontSize: 16, maxHeight: 120, paddingVertical: 10 }}
            accessibilityLabel="Mensaje"
          />
        </View>
        <Animated.View style={sendStyle}>
          <IconButton icon={SendHorizontal} label="Enviar" variant="primary" size={46} onPress={send} />
        </Animated.View>
      </View>
      <StickerPicker visible={stickers} onClose={() => setStickers(false)} onPick={onSendSticker} />
      <GamePicker visible={games} onClose={() => setGames(false)} onPick={onSendGame} />
    </View>
  );
}
