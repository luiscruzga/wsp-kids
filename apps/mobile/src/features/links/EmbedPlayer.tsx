/**
 * Player for a shared video inside the chat (Android/iOS): the platform's official embed in a WebView.
 * The page is a tiny wrapper with our own origin (YouTube refuses embeds without one). Kids can't browse away:
 * any navigation outside the player is blocked.
 */
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

const ORIGIN = 'https://pandi.app';

export function EmbedPlayer({ embedUrl, width, height }: { embedUrl: string; width: number; height: number }) {
  const host = new URL(embedUrl).hostname;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${embedUrl.replace(/"/g, '&quot;')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <WebView
        source={{ html, baseUrl: ORIGIN }}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        onShouldStartLoadWithRequest={(r) => {
          if (r.url === 'about:blank' || r.url.startsWith(ORIGIN)) return true;
          try {
            return new URL(r.url).hostname === host;
          } catch {
            return false;
          }
        }}
        style={{ flex: 1, backgroundColor: '#000' }}
      />
    </View>
  );
}
