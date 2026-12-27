import { MD3LightTheme, MD3Theme } from 'react-native-paper';

export const COLORS = {
  // Primary brand palette - modern deep indigo & sky
  primary: '#2563EB',
  primaryDark: '#1D4ED8',
  primaryLight: '#DBEAFE',
  primarySoft: '#EFF6FF',

  accent: '#0EA5E9',
  accentSoft: '#E0F2FE',

  // Semantic colors
  success: '#10B981',
  successDark: '#059669',
  successLight: '#D1FAE5',

  danger: '#EF4444',
  dangerDark: '#DC2626',
  dangerLight: '#FEE2E2',

  warning: '#F59E0B',
  warningDark: '#B45309',
  warningLight: '#FEF3C7',

  // Neutrals
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  featuredBg: '#F8FBFF',
  border: '#E2E8F0',
  borderLight: '#F1F5F9',

  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  // Dark surfaces (camera & hero)
  darkBg: '#0F172A',
  darkSurface: '#1E293B',
  darkBorder: '#334155',
  overlayDark: 'rgba(15, 23, 42, 0.55)',

  // Hero gradient & on-dark typography
  heroGradient: ['#0F172A', '#1E3A8A', '#2563EB'] as const,
  heroTextMuted: '#BFDBFE',
  heroTextSubtle: '#DBEAFE',
};

export const PAPER_THEME: MD3Theme = {
  ...MD3LightTheme,
  roundness: 14,
  colors: {
    ...MD3LightTheme.colors,
    primary: COLORS.primary,
    onPrimary: COLORS.textInverse,
    primaryContainer: COLORS.primaryLight,
    onPrimaryContainer: COLORS.primaryDark,
    secondary: COLORS.accent,
    onSecondary: COLORS.textInverse,
    secondaryContainer: COLORS.accentSoft,
    onSecondaryContainer: '#0369A1',
    tertiary: COLORS.success,
    onTertiary: COLORS.textInverse,
    tertiaryContainer: COLORS.successLight,
    onTertiaryContainer: COLORS.successDark,
    error: COLORS.danger,
    onError: COLORS.textInverse,
    errorContainer: COLORS.dangerLight,
    onErrorContainer: COLORS.dangerDark,
    background: COLORS.bg,
    onBackground: COLORS.text,
    surface: COLORS.surface,
    onSurface: COLORS.text,
    surfaceVariant: COLORS.surfaceMuted,
    onSurfaceVariant: COLORS.textSecondary,
    outline: COLORS.border,
    outlineVariant: COLORS.borderLight,
    elevation: {
      ...MD3LightTheme.colors.elevation,
      level0: 'transparent',
      level1: COLORS.surface,
      level2: COLORS.surface,
      level3: COLORS.featuredBg,
      level4: COLORS.primarySoft,
      level5: COLORS.primarySoft,
    },
  },
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
};

export const RADIUS = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 999,
};

export const TYPOGRAPHY = {
  heroTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  screenTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700' as const,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700' as const,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
  },
  bodySmall: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400' as const,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
  badge: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700' as const,
  },
};

export const LAYOUT = {
  screenPadding: SPACING.lg,
  cardPadding: SPACING.lg,
  tabBarBaseHeight: 58,
  hitSlop: { top: 8, bottom: 8, left: 8, right: 8 },
};

export const SHADOWS = {
  sm: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  md: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  lg: {
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 8,
  },
};
