const { createGlobPatternsForDependencies } = require('@nx/react/tailwind');
const { join } = require('path');
const colors = require('tailwindcss/colors');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    join(
      __dirname,
      '{src,pages,components,app,templates,providers,lib,modules}/**/*!(*.stories|*.spec).{ts,tsx,html}'
    ),
    ...createGlobPatternsForDependencies(__dirname),
  ],
  theme: {
    extend: {
      colors: {
        // OrbitChess palette: preserve legacy utility names for existing components.
        purple: 'red',
        slate: {
          ...colors.slate,
          200: '#dae5e2',
          300: '#c1d0cd',
          400: '#93aaa6',
          500: '#617a75',
          600: '#344b47',
          700: '#203430',
          800: '#162925',
          900: '#0d1917',
        },
        indigo: {
          ...colors.indigo,
          200: '#d1fae5',
          300: '#a7f3d0',
          400: '#6ee7b7',
          500: '#087f70',
          600: '#096459',
          700: '#064e44',
          800: '#06443c',
        },
      },
    },
    // colors: {

    // },
  },
  safelist: [
    {
      pattern: /bg-*-.+/,
      variants: ['focus', 'hover', 'active'],
    },
  ],
  //   aspectRatio: {
  //     auto: 'auto',
  //     square: '1 / 1',
  //     video: '16 / 9',
  //     1: '1',
  //     2: '2',
  //     3: '3',
  //     4: '4',
  //     5: '5',
  //     6: '6',
  //     7: '7',
  //     8: '8',
  //     9: '9',
  //     10: '10',
  //     11: '11',
  //     12: '12',
  //     13: '13',
  //     14: '14',
  //     15: '15',
  //     16: '16',
  //   },
  // },
  // variants: {
  //   aspectRatio: ['responsive', 'hover']
  // },
  // corePlugins: {
  //   aspectRatio: false,
  // },
  // plugins: [require('@tailwindcss/aspect-ratio')],
  plugins: [],
};
