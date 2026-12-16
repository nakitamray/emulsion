/**
 * The bindery: everything after the shutter happens in a small workshop after
 * hours. One warm lamp, walnut shelving, book cloth, gold foil and laid paper.
 * Colour still belongs to the photographs; the room only lends them light.
 */
export const bindery = {
  wall: '#15110D',
  wallLit: '#2A2018',
  lamp: '#F3CB8C',
  walnut: '#3B2717',
  walnutLight: '#6B4A2E',
  walnutDark: '#1E130B',
  brass: '#B8914B',
  brassLight: '#E9CF8E',
  brassDark: '#6E5222',
  laid: '#EADFC7',
  laidShade: '#D9CAAA',
  ink: '#1D1812',
  inkFaded: '#6B6254',
  rubber: '#B12E1D',
  thread: '#E8DCC0',
} as const;

export const foil = {
  gold: ['#7A5A1E', '#E7C977', '#FFF1C2', '#C9A04A', '#6D4F18'],
  silver: ['#5D5D5A', '#D8D6CF', '#FFFFFF', '#AFADA6', '#4E4E4B'],
} as const;

/** Fonts are referenced by family name in RN text and by file in Skia. */
export const bindFont = {
  fell: 'IMFellEnglish_400Regular',
  fellItalic: 'IMFellEnglish_400Regular_Italic',
  fellSC: 'IMFellEnglishSC_400Regular',
  typewriter: 'CutiveMono_400Regular',
  dot: 'VT323_400Regular',
} as const;

export const bindFontFiles = {
  fell: require('@expo-google-fonts/im-fell-english/400Regular/IMFellEnglish_400Regular.ttf'),
  fellItalic: require('@expo-google-fonts/im-fell-english/400Regular_Italic/IMFellEnglish_400Regular_Italic.ttf'),
  fellSC: require('@expo-google-fonts/im-fell-english-sc/400Regular/IMFellEnglishSC_400Regular.ttf'),
  typewriter: require('@expo-google-fonts/cutive-mono/400Regular/CutiveMono_400Regular.ttf'),
  dot: require('@expo-google-fonts/vt323/400Regular/VT323_400Regular.ttf'),
};

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const roman = (month0: number) => ROMAN[month0];
export const monthName = (month0: number) => MONTHS[month0];
