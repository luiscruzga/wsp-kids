/** Animated frames/stickers drawn over a participant tile with RN views (works on every platform). */
export const OVERLAYS = [
  { id: 'none', label: 'Sin marco', emoji: '🚫' },
  { id: 'corazones', label: 'Corazones', emoji: '💖' },
  { id: 'estrellas', label: 'Estrellas', emoji: '⭐' },
  { id: 'gamer', label: 'Gamer neón', emoji: '🕹️' },
  { id: 'arcoiris', label: 'Arcoíris', emoji: '🌈' },
  { id: 'nieve', label: 'Nieve', emoji: '❄️' },
  { id: 'confeti', label: 'Confeti', emoji: '🎊' },
  { id: 'burbujas', label: 'Burbujas', emoji: '🫧' },
  { id: 'emojis', label: 'Emojis', emoji: '🤩' },
  { id: 'fiesta', label: 'Modo fiesta', emoji: '🪩' },
  { id: 'flores', label: 'Flores', emoji: '🌷' },
  { id: 'fuego', label: 'Fuego', emoji: '🔥' },
  { id: 'espacio', label: 'Espacio', emoji: '🚀' },
] as const;

export type OverlayId = (typeof OVERLAYS)[number]['id'];

export const isOverlayId = (v: unknown): v is OverlayId => typeof v === 'string' && OVERLAYS.some((o) => o.id === v);

/** Participant attribute key (when the token allows updating attributes). */
export const OVERLAY_ATTR = 'pandi.overlay';
export const OVERLAY_TOPIC = 'pandi-overlay';
