/**
 * Pandi design tokens. Single source of truth for colors, radii, spacing, type and elevation.
 * See STYLES.md at the repo root before changing anything here.
 *
 * Visual language: "sticker pop" — warm cream paper, chunky ink outlines (2px),
 * hard offset shadows (no blur), rounded-but-not-pill shapes and a saturated
 * candy palette used in *blocks*, never as gradients over everything.
 */

export const palette = {
  ink: '#1E1B2E',
  ink2: '#3B3752',
  cream: '#FFF7EC',
  paper: '#FFFFFF',
  sand: '#F4E9DA',
  tangerine: '#FF6B3D',
  tangerineDark: '#E0501F',
  sunshine: '#FFC83D',
  mint: '#2EC4A6',
  sky: '#4DA8FF',
  bubblegum: '#FF7AA8',
  grape: '#7C5CFF',
  lime: '#A6E22E',
  danger: '#F2384B',
  night: '#14121F',
  night2: '#1E1B2E',
  night3: '#2A2640',
  moon: '#F5EEE2',
} as const;

export type ThemeName = 'light' | 'dark';

export interface Theme {
  name: ThemeName;
  colors: {
    bg: string;
    bgAlt: string;
    surface: string;
    surfaceAlt: string;
    border: string; // chunky outline color
    borderSoft: string;
    text: string;
    textMuted: string;
    textInverse: string;
    primary: string;
    primaryPressed: string;
    onPrimary: string;
    accent: string;
    success: string;
    warning: string;
    danger: string;
    info: string;
    shadow: string; // hard offset shadow color
    overlay: string;
    skeleton: string;
    skeletonHighlight: string;
    bubbleMine: string;
    bubbleOther: string;
    notice: string;
  };
}

export const lightTheme: Theme = {
  name: 'light',
  colors: {
    bg: palette.cream,
    bgAlt: palette.sand,
    surface: palette.paper,
    surfaceAlt: '#FFF1DF',
    border: palette.ink,
    borderSoft: '#E7DCCB',
    text: palette.ink,
    textMuted: '#6E6880',
    textInverse: palette.cream,
    primary: palette.tangerine,
    primaryPressed: palette.tangerineDark,
    onPrimary: '#FFFFFF',
    accent: palette.sunshine,
    success: palette.mint,
    warning: palette.sunshine,
    danger: palette.danger,
    info: palette.sky,
    shadow: palette.ink,
    overlay: 'rgba(30,27,46,0.55)',
    skeleton: '#EFE3D2',
    skeletonHighlight: '#FFF7EC',
    bubbleMine: palette.tangerine,
    bubbleOther: palette.paper,
    notice: '#FFE9A8',
  },
};

export const darkTheme: Theme = {
  name: 'dark',
  colors: {
    bg: palette.night,
    bgAlt: '#191626',
    surface: palette.night2,
    surfaceAlt: palette.night3,
    border: '#5A5478',
    borderSoft: '#2F2B45',
    text: palette.moon,
    textMuted: '#A49DBB',
    textInverse: palette.ink,
    primary: '#FF7A50',
    primaryPressed: palette.tangerine,
    onPrimary: '#1A0F0A',
    accent: palette.sunshine,
    success: '#3FD9B9',
    warning: '#FFD15C',
    danger: '#FF5A6B',
    info: '#6BB8FF',
    shadow: '#000000',
    overlay: 'rgba(0,0,0,0.6)',
    skeleton: '#26223A',
    skeletonHighlight: '#332E4D',
    bubbleMine: '#FF7A50',
    bubbleOther: palette.night3,
    notice: '#4A3F1C',
  },
};

/** Candy colors assigned to rooms / friends (cycled by hash). */
export const candy = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.grape, palette.sunshine, palette.lime] as const;

export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displaySemi: 'BricolageGrotesque_600SemiBold',
  body: 'Nunito_500Medium',
  bodyBold: 'Nunito_800ExtraBold',
  bodySemi: 'Nunito_700Bold',
} as const;

export const type = {
  hero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, letterSpacing: -1 },
  h1: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.display, fontSize: 22, lineHeight: 27, letterSpacing: -0.3 },
  h3: { fontFamily: fonts.displaySemi, fontSize: 18, lineHeight: 23 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  bodyBold: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 18 },
  tiny: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.4 },
} as const;

/** Hard offset "sticker" shadow. Use sparingly: cards, primary buttons, modals. */
export function hardShadow(theme: Theme, offset = 4) {
  return {
    shadowColor: theme.colors.shadow,
    shadowOffset: { width: offset, height: offset },
    shadowOpacity: theme.name === 'dark' ? 0.9 : 1,
    shadowRadius: 0,
    elevation: 0, // android: emulated by <StickerShadow/> (elevation can't do hard shadows)
  };
}

export const breakpoints = { tablet: 768, desktop: 1100 } as const;
export const motion = { fast: 140, base: 220, slow: 420, spring: { damping: 16, stiffness: 180, mass: 0.8 } } as const;

/** Entrances of overlays (toasts, modals, dialogs): a short ease-out glide, no bounce. */
export const overlayEnter = { duration: 240 } as const;
