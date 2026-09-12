/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        tempo: {
          50: '#f4f6ff',
          100: '#eef2ff',
          500: '#6366f1',
          600: '#4f46e5',
          900: '#1e1b4b',
        },
        brand: {
          dark: '#0a0d14',
          card: '#121824',
          accent: '#10b981',
          tempoBlue: '#0066ff',
        }
      }
    },
  },
  plugins: [],
}
