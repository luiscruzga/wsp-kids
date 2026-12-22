import { createElement } from 'react';

/** Web: the platform's official embed in an iframe (sandboxed, no popups or top navigation). */
export function EmbedPlayer({ embedUrl, width, height }: { embedUrl: string; width: number; height: number }) {
  return createElement('iframe', {
    src: embedUrl,
    width,
    height,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowFullScreen: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
    sandbox: 'allow-scripts allow-same-origin allow-presentation',
    style: { border: 0, display: 'block', background: '#000', borderRadius: 14 },
  });
}
