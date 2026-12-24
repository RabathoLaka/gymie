import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base:'./',
  publicDir: false,
  plugins:[react(),tailwindcss()],
  build:{
    target:'safari16',
    chunkSizeWarningLimit: 640,
    rolldownOptions: {
      input:'app.html',
      output: {
        entryFileNames:'assets/gymie-[hash].js',
        chunkFileNames:'assets/[name]-[hash].js',
        assetFileNames:'assets/[name]-[hash][extname]',
      },
    },
  },
});
