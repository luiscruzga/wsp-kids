import { useShareIntent } from 'expo-share-intent';
import { useEffect } from 'react';

import { findSharedUrl } from './links/platforms';

/**
 * Receives what other apps share to Pandi from Android's share sheet: images (e.g. a Roblox screenshot) and
 * links to videos (TikTok, Instagram, YouTube…: their "Compartir" sends text with the link).
 */
export function ShareIntentBridge({ onImage, onLink }: { onImage: (uri: string) => void; onLink: (url: string) => void }) {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ resetOnBackground: true });
  useEffect(() => {
    if (!hasShareIntent) return;
    const file = shareIntent.files?.find((f) => f.mimeType?.startsWith('image/'));
    const url = findSharedUrl([shareIntent.webUrl, shareIntent.text].filter(Boolean).join(' '));
    if (file) onImage(file.path.startsWith('file://') || file.path.startsWith('content://') ? file.path : `file://${file.path}`);
    else if (url) onLink(url);
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, onImage, onLink]);
  return null;
}
