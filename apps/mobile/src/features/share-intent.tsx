import { useShareIntent } from 'expo-share-intent';
import { useEffect } from 'react';

/** Receives images sent to Pandi from Android's share sheet (e.g. a Roblox screenshot). */
export function ShareIntentBridge({ onImage }: { onImage: (uri: string) => void }) {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ resetOnBackground: true });
  useEffect(() => {
    if (!hasShareIntent) return;
    const file = shareIntent.files?.find((f) => f.mimeType?.startsWith('image/'));
    if (file) onImage(file.path.startsWith('file://') || file.path.startsWith('content://') ? file.path : `file://${file.path}`);
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, onImage]);
  return null;
}
