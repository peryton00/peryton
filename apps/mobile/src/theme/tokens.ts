export const colors = {
  // Base & Surface
  bgCanvas: '#04060D',
  bgElevated: '#080D1A',
  bgNavy: '#000871',
  bgMidnight: '#241571',

  // Shades of Blue
  blueCore: '#0015FF',
  blueAzure: '#007FFF',
  blueSapphire: '#0F52BA',
  bluePersian: '#2438BD',
  blueCerulean: '#007BA7',
  blueArgentina: '#70B8FF',
  blueSky: '#99CCFF',
  blueElectric: '#52E8FF',
  blueAqua: '#0AFFFF',
  blueCeleste: '#ADFFFF',

  // Text & Borders
  textPrimary: '#F2F7FF',
  textSecondary: '#99CCFF',
  textMuted: '#70B8FF',
  glassBorder: 'rgba(153, 204, 255, 0.22)',
  glassBorderSubtle: 'rgba(112, 184, 255, 0.16)',
  glassSurface: 'rgba(10, 18, 42, 0.42)',
  glassFrosted: 'rgba(8, 14, 34, 0.68)',

  // Semantic Status
  healthyBg: 'rgba(10, 255, 255, 0.12)',
  healthyText: '#0AFFFF',
  activeBg: 'rgba(0, 127, 255, 0.15)',
  activeText: '#007FFF',
  pendingBg: 'rgba(112, 184, 255, 0.14)',
  pendingText: '#70B8FF',
  alertBg: 'rgba(255, 77, 109, 0.14)',
  alertText: '#FF4D6D',
} as const;

export const fonts = {
  display: 'Nevera',
  tech: 'Croparo',
  sans: 'IBMPlexSans_400Regular',
  sansMedium: 'IBMPlexSans_500Medium',
  sansSemiBold: 'IBMPlexSans_600SemiBold',
  sansBold: 'IBMPlexSans_700Bold',
} as const;

export const radii = {
  card: 20,
  frosted: 16,
  pill: 999,
  input: 14,
} as const;
