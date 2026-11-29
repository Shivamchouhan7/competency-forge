module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#152435',
        muted: '#64748b',
        canvas: '#f5f6f8',
        brand: '#176b5b',
        accent: '#e8a34b'
      },
      boxShadow: {
        soft: '0 12px 36px rgba(21, 36, 53, 0.07)'
      }
    }
  },
  plugins: []
};
