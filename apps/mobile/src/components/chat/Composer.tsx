import { BarChart3, Camera, Clapperboard, Gamepad2, ImagePlay, ImagePlus, Keyboard as KeyboardIcon, Laugh, Megaphone, Mic, Plus, Reply, SendHorizontal, Smile, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, Text } from '@/components/ui';
import type { Game, GifItem, Message } from '@/lib/api-types';
import { GifPicker } from '@/features/gifs/GifPicker';
import { VoiceRecorder, type VoiceClip } from '@/features/chat-extras/VoiceRecorder';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, motion, radius } from '@/theme/tokens';
import type { StickerSend } from '@/features/stickers/api';
import type { GameDef as ArcadeGame } from '@/features/arcade/types';
import { GamePicker, StickerPicker } from './Pickers';
import { EmojiPicker } from '@/features/emoji/EmojiPicker';

function replyPreview(m: Message) {
  if (m.kind === 'text') return m.body;
  if (m.kind === 'image') return '📷 Imagen';
  if (m.kind === 'voice') return '🎤 Audio';
  if (m.kind === 'sticker') return '✨ Sticker';
  if (m.kind === 'gif') return '🎞️ GIF';
  if (m.kind === 'announcement') return `📢 ${m.body || 'Comunicado'}`;
  if (m.kind === 'link') return `🎬 ${m.meta?.link?.title ?? 'Video'}`;
  if (m.kind === 'poll') return `📊 ${m.body}`;
  return m.body || '💬 Mensaje';
}

export function Composer({
  onSendText,
  onSendSticker,
  onSendGame,
  onSendArcade,
  onPickImage,
  canImages,
  canGames = true,
  disabledReason,
  onCreatePoll,
  onShareLink,
  cooldownUntil,
  restoreDraft,
  replyTo,
  onCancelReply,
  onSendVoice,
  onSendGif,
  onAnnounce,
}: {
  onSendText: (t: string) => void;
  onSendSticker: (s: StickerSend) => void;
  onSendGame: (g: Game) => void;
  /** Pandi Arcade game → "¡Juguemos!" card (listed first in the games picker) */
  onSendArcade?: (g: ArcadeGame) => void;
  onPickImage: (camera: boolean) => void;
  canImages: boolean;
  /** false when the kid's adults paused the games */
  canGames?: boolean;
  disabledReason?: string | null;
  // ── chat extras ──
  onCreatePoll?: () => void;
  /** Share a TikTok/Instagram/YouTube… video (adults, or kids whose adults turned it on) */
  onShareLink?: () => void;
  /** antispam: epoch ms until sending is allowed again */
  cooldownUntil?: number | null;
  /** put back text the server rejected (e.g. 429 slow_down) */
  restoreDraft?: { text: string; key: number } | null;
  /** reply in progress (shown above the input) */
  replyTo?: Message | null;
  onCancelReply?: () => void;
  /** voice notes (undefined when the kid's adults turned audios off) */
  onSendVoice?: (clip: VoiceClip) => void;
  /** GIPHY GIF + the search that found it (undefined when the kid's adults turned images off) */
  onSendGif?: (gif: GifItem, query: string | undefined) => void;
  /** adults in family chats: "📢 Comunicado" that plays out loud on everyone's phone */
  onAnnounce?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [stickers, setStickers] = useState(false);
  const [games, setGames] = useState(false);
  const [gifs, setGifs] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [recording, setRecording] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const cooldown = cooldownUntil && cooldownUntil > now ? Math.ceil((cooldownUntil - now) / 1000) : 0;
  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [cooldownUntil]);
  useEffect(() => {
    if (restoreDraft?.text) setText((cur) => (cur.trim() ? `${restoreDraft.text} ${cur}` : restoreDraft.text));
  }, [restoreDraft?.key, restoreDraft?.text]);
  const canSend = text.trim().length > 0 && !cooldown;
  const sendStyle = useAnimatedStyle(() => ({ transform: [{ scale: withSpring(canSend ? 1 : 0.85, motion.spring) }, { rotate: withSpring(canSend ? '0deg' : '-25deg', motion.spring) }] }));

  const send = () => {
    const t = text.trim();
    if (!t || cooldown) return;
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
      style={({ pressed }) => ({ width: 78, alignItems: 'center', gap: 6, transform: [{ scale: pressed ? 0.92 : 1 }] })}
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
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 6, rowGap: 12, paddingVertical: 14, paddingHorizontal: 6, borderBottomWidth: 2, borderBottomColor: c.borderSoft }}>
          {canImages && action('Galería', ImagePlus, '#4DA8FF', () => onPickImage(false))}
          {canImages && Platform.OS !== 'web' && action('Cámara', Camera, '#2EC4A6', () => onPickImage(true))}
          {canGames && action('Juego', Gamepad2, '#FFC83D', () => setGames(true))}
          {action('Sticker', Smile, '#FF7AA8', () => setStickers(true))}
          {onSendGif && action('GIF', ImagePlay, '#A6E22E', () => setGifs(true))}
          {onAnnounce && action('Comunicado', Megaphone, '#FFC83D', onAnnounce)}
          {onShareLink && action('Video', Clapperboard, '#FF6B3D', onShareLink)}
          {onCreatePoll && action('Encuesta', BarChart3, '#7C5CFF', onCreatePoll)}
        </Animated.View>
      )}
      {cooldown > 0 && (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8, backgroundColor: c.warning, borderBottomWidth: 2, borderBottomColor: c.border }}>
          <Text variant="bodyBold" color="#1E1B2E">
            ¡Más despacio! 🐢 Espera {cooldown} s
          </Text>
        </Animated.View>
      )}
      {!!replyTo && (
        <Animated.View entering={FadeIn.duration(150)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8 }}>
          <Reply size={18} color={c.primary} />
          <View style={{ flex: 1, borderLeftWidth: 4, borderLeftColor: c.primary, paddingLeft: 8 }}>
            <Text variant="tiny" color={c.primary}>
              Respondiendo a {replyTo.sender?.displayName ?? 'un mensaje'}
            </Text>
            <Text variant="small" muted numberOfLines={1}>
              {replyPreview(replyTo)}
            </Text>
          </View>
          <IconButton icon={X} label="Cancelar respuesta" variant="ghost" size={36} onPress={onCancelReply} />
        </Animated.View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8 }}>
        {recording ? (
          <VoiceRecorder
            onDone={(clip) => {
              setRecording(false);
              if (clip) onSendVoice?.(clip);
            }}
          />
        ) : (
        <>
        <IconButton icon={menu ? X : Plus} label={menu ? 'Cerrar opciones' : 'Más opciones'} onPress={() => setMenu(!menu)} size={46} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, backgroundColor: c.bg, minHeight: 46, paddingLeft: 14 }}>
          <TextInput
            onFocus={() => Platform.OS !== 'web' && setEmoji(false)}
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
            style={{ flex: 1, color: c.text, fontFamily: fonts.bodySemi, fontSize: 16, maxHeight: 120, paddingVertical: 10 }}
            accessibilityLabel="Mensaje"
          />
          <IconButton
            icon={emoji ? KeyboardIcon : Laugh}
            label={emoji ? 'Cerrar emojis' : 'Emojis'}
            variant="ghost"
            size={42}
            onPress={() => {
              if (!emoji) Keyboard.dismiss();
              setEmoji(!emoji);
            }}
          />
        </View>
        {onSendVoice && !text.trim() && !cooldown ? (
          <IconButton icon={Mic} label="Grabar un audio" variant="primary" size={46} onPress={() => (Keyboard.dismiss(), setEmoji(false), setMenu(false), setRecording(true))} />
        ) : (
          <Animated.View style={sendStyle}>
            <IconButton icon={SendHorizontal} label={cooldown ? `Espera ${cooldown} segundos` : 'Enviar'} variant="primary" size={46} onPress={send} />
          </Animated.View>
        )}
        </>
        )}
      </View>
      {emoji && (
        <EmojiPicker
          onInsert={(e) => setText((t) => t + e)}
          onSendAnimated={(e) => {
            if (cooldown) return;
            onSendText(e);
            setEmoji(false);
          }}
        />
      )}
      <StickerPicker visible={stickers} onClose={() => setStickers(false)} onPick={onSendSticker} />
      {onSendGif && (
        <GifPicker
          visible={gifs}
          onClose={() => setGifs(false)}
          onPick={(g, q) => {
            if (!cooldown) onSendGif(g, q);
          }}
        />
      )}
      <GamePicker visible={games} onClose={() => setGames(false)} onPick={onSendGame} onPickArcade={onSendArcade} />
    </View>
  );
}
