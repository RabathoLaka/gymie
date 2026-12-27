import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base:'./',
  // Only explicitly requested private builds may consume the restricted browser Maps key.
  define: process.env.VITE_HOUSEHOLD_SERVER==='true' ? {} : {
    'import.meta.env.VITE_HOUSEHOLD_SERVER':JSON.stringify('false'),
    'import.meta.env.VITE_GOOGLE_MAPS_API_KEY':JSON.stringify('')
  },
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
