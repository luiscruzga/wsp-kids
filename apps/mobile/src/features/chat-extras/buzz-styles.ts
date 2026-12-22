/** "Zumbidos" in the style of MSN, and more: each one is an animation thrown at the other screen (BuzzOverlay). */
import { palette } from '@/theme/tokens';

export type BuzzStyleId = 'clasico' | 'globo' | 'pastel' | 'nieve' | 'almohada' | 'confeti' | 'besos' | 'burbujas';

export interface BuzzStyle {
  id: BuzzStyleId;
  label: string;
  emoji: string;
  /** "¡Sofía te lanzó un globo de agua!" */
  verb: string;
  /** "¡Lanzaste un globo de agua!" */
  mine: string;
  /** Who throws it (null = no thrower: shake, bubbles, confetti cannon). */
  thrower: string | null;
  /** What flies across the screen. */
  projectile: string | null;
  /** Splat color on impact (null = no splat) and how see-through it is. */
  splat: string | null;
  splatOpacity?: number;
  /** Particles that burst out on impact. */
  particles: string[];
  /** Pill color in the chat. */
  color: string;
}

export const BUZZ_STYLES: BuzzStyle[] = [
  { id: 'clasico', label: 'Zumbido', emoji: '📳', verb: 'te mandó un zumbido', mine: 'Mandaste un zumbido', thrower: null, projectile: null, splat: null, particles: [], color: palette.sunshine },
  { id: 'globo', label: 'Globo de agua', emoji: '💦', verb: 'te lanzó un globo de agua', mine: 'Lanzaste un globo de agua', thrower: '🧒', projectile: '🎈', splat: palette.sky, splatOpacity: 0.55, particles: ['💧', '💦', '💧', '💧', '💦', '💧', '💧', '💦'], color: palette.sky },
  { id: 'pastel', label: 'Pastelazo', emoji: '🥧', verb: 'te tiró un pastelazo', mine: 'Tiraste un pastelazo', thrower: '🧑‍🍳', projectile: '🥧', splat: palette.sunshine, splatOpacity: 0.8, particles: ['🍓', '🍰', '🍒', '✨', '🍓', '🍰'], color: palette.bubblegum },
  { id: 'nieve', label: 'Bola de nieve', emoji: '❄️', verb: 'te lanzó una bola de nieve', mine: 'Lanzaste una bola de nieve', thrower: '⛄', projectile: '⚪', splat: palette.sky, splatOpacity: 0.3, particles: ['❄️', '❄️', '✨', '❄️', '❄️', '✨', '❄️'], color: palette.sky },
  { id: 'almohada', label: 'Almohadazo', emoji: '🪶', verb: 'te dio un almohadazo', mine: 'Diste un almohadazo', thrower: '🧒', projectile: '☁️', splat: null, particles: ['🪶', '🪶', '🪶', '🪶', '🪶', '🪶', '🪶', '🪶', '🪶'], color: palette.grape },
  { id: 'confeti', label: 'Confeti', emoji: '🎉', verb: 'te tiró confeti', mine: 'Tiraste confeti', thrower: null, projectile: null, splat: null, particles: ['🎉', '🎊', '✨', '🎈', '⭐', '🎉', '🎊', '✨', '🎈', '⭐', '🎉', '🎊'], color: palette.sunshine },
  { id: 'besos', label: 'Besos y abrazos', emoji: '💖', verb: 'te mandó besos y abrazos', mine: 'Mandaste besos y abrazos', thrower: '🐼', projectile: '💋', splat: palette.bubblegum, splatOpacity: 0.35, particles: ['💖', '💕', '💗', '💞', '💖', '💕', '💗'], color: palette.bubblegum },
  { id: 'burbujas', label: 'Burbujas', emoji: '🫧', verb: 'te sopló burbujas', mine: 'Soplaste burbujas', thrower: null, projectile: null, splat: null, particles: ['🫧', '🫧', '🫧', '🫧', '🫧', '🫧', '🫧', '🫧', '🫧', '🫧'], color: palette.mint },
];

export const buzzStyleOf = (id: string | undefined | null): BuzzStyle => BUZZ_STYLES.find((s) => s.id === id) ?? BUZZ_STYLES[0]!;
