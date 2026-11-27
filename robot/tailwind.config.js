/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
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
      },
      borderRadius: {
        sm: '8px',
        md: '10px',
        lg: '14px',
        xl: '20px',
        full: '9999px',
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        xxl: '24px',
        xxxl: '32px',
      },
      fontSize: {
        xs: ['10px', '14px'],
        sm: ['12px', '16px'],
        md: ['13px', '18px'],
        base: ['14px', '20px'],
        lg: ['16px', '22px'],
        xl: ['20px', '28px'],
        xxl: ['24px', '32px'],
      },
    },
  },
  plugins: [],
};
