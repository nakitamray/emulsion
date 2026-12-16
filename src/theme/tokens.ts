/**
 * Design tokens.
 *
 * Pure black, one off-white ink, and nothing else. Every other colour on
 * screen comes from a photo someone took.
 */
export const color = {
  black: '#000000',
  ink: '#EFE9DF',
  /** Hairlines and empty slots. */
  hair: 'rgba(239, 233, 223, 0.12)',
} as const;

/** Text is the ink at a few fixed strengths. */
export const ink = {
  full: 1,
  dim: 0.42,
  dimmer: 0.26,
} as const;

export const font = {
  light: 'InterTight_300Light',
  regular: 'InterTight_400Regular',
  medium: 'InterTight_500Medium',
} as const;

export const type = {
  title: { fontFamily: font.light, fontSize: 24, letterSpacing: -0.5, color: color.ink },
  body: { fontFamily: font.light, fontSize: 15, letterSpacing: -0.1, color: color.ink },
  small: { fontFamily: font.light, fontSize: 12, letterSpacing: 0, color: color.ink },
  micro: { fontFamily: font.light, fontSize: 10, letterSpacing: 0.2, color: color.ink },
} as const;

export const motion = {
  object: { damping: 18, stiffness: 180, mass: 0.9 },
  snappy: { damping: 22, stiffness: 320, mass: 0.6 },
  slow: { damping: 26, stiffness: 90, mass: 1 },
} as const;
