import { StyleSheet } from 'react-native';

// ─── Color Palette (matching web @theme) ────────────────────────────
export const Colors = {
  accent: '#6c63ff',
  accentHover: '#5a52e0',
  accentLight: 'rgba(108, 99, 255, 0.15)',
  accentGlow: 'rgba(108, 99, 255, 0.4)',

  danger: '#ff4757',
  dangerLight: 'rgba(255, 71, 87, 0.15)',
  dangerBorder: 'rgba(255, 71, 87, 0.3)',

  success: '#2ed573',
  successLight: 'rgba(46, 213, 115, 0.12)',
  successBorder: 'rgba(46, 213, 115, 0.5)',

  warning: '#ffa502',
  warningLight: 'rgba(255, 165, 2, 0.06)',
  warningBorder: 'rgba(255, 165, 2, 0.2)',

  bgBase: '#080810',
  bgSurface: 'rgba(255, 255, 255, 0.04)',
  bgSurfaceHover: 'rgba(255, 255, 255, 0.06)',
  bgOverlay: 'rgba(255, 255, 255, 0.03)',

  border: 'rgba(255, 255, 255, 0.08)',
  borderLight: 'rgba(255, 255, 255, 0.12)',
  borderAccent: 'rgba(108, 99, 255, 0.25)',

  textPrimary: '#f0f0ff',
  textSecondary: 'rgba(255, 255, 255, 0.7)',
  textMuted: 'rgba(255, 255, 255, 0.45)',
  textDim: 'rgba(255, 255, 255, 0.25)',
  textDisabled: 'rgba(255, 255, 255, 0.35)',

  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',
} as const;

// ─── Spacing ────────────────────────────────────────────────────────
export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

// ─── Border Radii ───────────────────────────────────────────────────
export const Radii = {
  sm: 8,
  md: 10,
  lg: 14,
  xl: 20,
  full: 9999,
} as const;

// ─── Font Sizes ─────────────────────────────────────────────────────
export const FontSize = {
  xs: 10,
  sm: 12,
  md: 13,
  base: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

// ─── Shared NativeWind Classes ──────────────────────────────────────
export const SharedClasses = {
  card: 'bg-bgSurface border border-border rounded-xl p-xxl',
  cardHeader: 'flex-row items-center gap-md mb-lg',
  cardTitle: 'text-lg font-bold text-textPrimary tracking-tight',
  buttonPrimary: 'bg-accent rounded-md py-md px-xl items-center justify-center',
  buttonPrimaryText: 'text-white text-base font-semibold',
  buttonOutline: 'bg-bgSurfaceHover border border-borderLight rounded-lg py-md px-lg items-center justify-center',
  buttonOutlineText: 'text-textSecondary text-md font-semibold',
  disabledOpacity: 'opacity-30',
} as const;

export const SharedStyles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgSurface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.xl,
    padding: Spacing.xxl,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  cardTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  buttonPrimary: {
    backgroundColor: Colors.accent,
    borderRadius: Radii.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimaryText: {
    color: Colors.white,
    fontSize: FontSize.base,
    fontWeight: '600',
  },
  buttonOutline: {
    backgroundColor: Colors.bgSurfaceHover,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    borderRadius: Radii.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOutlineText: {
    color: Colors.textSecondary,
    fontSize: FontSize.md,
    fontWeight: '600',
  },
  disabledOpacity: {
    opacity: 0.3,
  },
});
