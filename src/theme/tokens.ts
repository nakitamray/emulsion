/**
 * Design tokens. The chrome stays neutral and editorial so the colours pulled
 * out of each photo are the only saturated thing on screen.
 */
export const color = {
  paperStock: '#F6F3EC',
  cardboardMount: '#EFECE4',
  lightboxGlow: '#FFFDF8',
  darkroomBlack: '#121212',
  inkCarbon: '#161616',
  inkGraphite: '#5E5B55',
  inkStamp: '#C93B2B',
  hairline: 'rgba(22, 22, 22, 0.14)',

  // Camera body / darkroom chrome
  bodyBlack: '#0B0B0A',
  bodyInk: '#E9E4D8',
  bodyMuted: '#8D877C',
  bodyHairline: 'rgba(233, 228, 216, 0.16)',
  safelight: '#B3261E',
} as const;

export const font = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
} as const;

export const type = {
  display: { fontFamily: font.serif, fontSize: 40, letterSpacing: -0.8, lineHeight: 42 },
  title: { fontFamily: font.serif, fontSize: 28, letterSpacing: -0.56, lineHeight: 30 },
  italic: { fontFamily: font.serifItalic, fontSize: 20, letterSpacing: -0.3 },
  label: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.8 },
  micro: { fontFamily: font.mono, fontSize: 8.5, letterSpacing: 1.2 },
} as const;

export const motion = {
  /** Spring used for anything that should feel like a physical object. */
  object: { damping: 18, stiffness: 180, mass: 0.9 },
  snappy: { damping: 22, stiffness: 320, mass: 0.6 },
} as const;
