// Build: npx tailwindcss@3 -c build/tailwind.config.js -i build/input.css -o app.css --minify
module.exports = {
  content: ['./index.html'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        board: { bg: '#0b0f17', card: '#131a26', border: '#243044' },
      },
    },
  },
};
