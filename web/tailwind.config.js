/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gov: {
          navy: '#0F2B5B',
          blue: '#1D4ED8',
          slate: '#F1F5F9',
        },
      },
    },
  },
  plugins: [],
};
