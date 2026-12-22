/**
 * Chat card for a shared video/link (message kind 'link'): thumbnail, platform, title and author.
 * "Ver aquí" plays it inside Pandi with the platform's official player; "Abrir" opens it in its own app.
 */
import { Image } from 'expo-image';
import { ExternalLink, Play } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, useWindowDimensions, View } from 'react-native';

import { AppModal, Button, Text } from '@/components/ui';
import type { LinkPreview, Message } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';
import { EmbedPlayer } from './EmbedPlayer';
import { PLATFORMS } from './platforms';

const CARD_W = 250;

export function LinkCard({ message, mine }: { message: Message; mine: boolean }) {
  const link = message.meta?.link;
  const [playing, setPlaying] = useState(false);
  if (!link) return null;
  const p = PLATFORMS[link.platform];
  const thumbH = link.shape === 'vertical' ? 300 : link.shape === 'square' ? CARD_W : Math.round((CARD_W * 9) / 16);
  const open = () => Linking.openURL(link.url).catch(() => {});
  const play = () => (link.embedUrl ? setPlaying(true) : open());

  return (
    <View style={{ width: CARD_W, gap: 6, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: CARD_W, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
        <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={`Ver ${link.title ?? `video de ${p.label}`}`}>
          <View style={{ height: thumbH, backgroundColor: p.color, alignItems: 'center', justifyContent: 'center' }}>
            {link.thumbnailUrl ? (
              <Image source={{ uri: link.thumbnailUrl }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={150} />
            ) : (
              <Text style={{ fontSize: 56, lineHeight: 64 }}>{p.emoji}</Text>
            )}
            {!!link.embedUrl && (
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: palette.tangerine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `3px 3px 0px ${palette.ink}` }}>
                <Play size={26} color={palette.ink} fill={palette.ink} />
              </View>
            )}
            <View style={{ position: 'absolute', top: 8, left: 8, flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink }}>
              <Text variant="tiny" color={palette.ink}>
                {p.emoji} {p.label.toUpperCase()}
              </Text>
            </View>
          </View>
        </Pressable>
        <View style={{ padding: 10, gap: 6, borderTopWidth: 2, borderColor: palette.ink }}>
          {!!link.title && (
            <Text variant="bodyBold" color={palette.ink} numberOfLines={2}>
              {link.title}
            </Text>
          )}
          {!!link.author && (
            <Text variant="tiny" color={palette.ink2} numberOfLines={1}>
              {link.author}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!!link.embedUrl && <Button label="Ver aquí" icon={Play} size="sm" onPress={play} />}
            <Button label="Abrir" icon={ExternalLink} size="sm" variant="secondary" onPress={open} />
          </View>
        </View>
      </View>
      {!!message.body && (
        <View style={{ maxWidth: CARD_W, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: mine ? palette.tangerine : palette.cream }}>
          <Text color={palette.ink}>{message.body}</Text>
        </View>
      )}
      {link.embedUrl && <PlayerModal link={link} visible={playing} onClose={() => setPlaying(false)} />}
    </View>
  );
}

function PlayerModal({ link, visible, onClose }: { link: LinkPreview; visible: boolean; onClose: () => void }) {
  const win = useWindowDimensions();
  const maxW = Math.min(win.width - 48, 760);
  const maxH = win.height * 0.68;
  let w: number;
  let h: number;
  if (link.platform === 'spotify') {
    w = Math.min(maxW, 480);
    h = 352;
  } else if (link.shape === 'vertical') {
    h = Math.min(maxH, link.platform === 'instagram' ? 720 : 680);
    w = Math.min(maxW, link.platform === 'instagram' ? 400 : Math.round((h * 9) / 16));
  } else if (link.shape === 'square') {
    w = Math.min(maxW, 420);
    h = Math.min(maxH, w + 200);
  } else {
    w = maxW;
    h = Math.round((w * 9) / 16);
  }
  return (
    <AppModal visible={visible} onClose={onClose} title={link.title ?? `Video de ${PLATFORMS[link.platform].label}`} subtitle={link.author ?? undefined} maxWidth={Math.max(w + 48, 360)} scroll={false}>
      <View style={{ alignItems: 'center' }}>{visible && <EmbedPlayer embedUrl={link.embedUrl!} width={w} height={h} />}</View>
    </AppModal>
  );
}
