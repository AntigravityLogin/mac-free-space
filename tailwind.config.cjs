/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Dark mode colors (default)
        mac: {
          bg: '#1e1e1e',
          card: '#252526',
          border: '#333333',
          accent: '#0A84FF',
          success: '#30D158',
          warning: '#FF9F0A',
          danger: '#FF453A',
          muted: '#8E8E93',
          text: '#ffffff',
          textSecondary: '#b0b0b0',
          hover: '#2d2d2d',
          active: '#3a3a3a',
        },
        // Light mode colors (will be used with .light class or [data-theme="light"])
        light: {
          bg: '#f5f5f7',
          card: '#ffffff',
          border: '#d1d1d6',
          accent: '#007AFF',
          success: '#34C759',
          warning: '#FF9500',
          danger: '#FF3B30',
          muted: '#8E8E93',
          text: '#1d1d1f',
          textSecondary: '#6e6e73',
          hover: '#f0f0f0',
          active: '#e8e8e8',
        }
      }
    },
  },
  plugins: [],
}
