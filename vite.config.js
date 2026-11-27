import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const pathSegments = id.split(/[\\/]/);
          const nodeModulesIndex = pathSegments.lastIndexOf('node_modules');
          if (nodeModulesIndex === -1) return;

          const packageName = pathSegments[nodeModulesIndex + 1];
          const scopedPackageName = packageName?.startsWith('@')
            ? `${packageName}/${pathSegments[nodeModulesIndex + 2]}`
            : packageName;

          if (['react', 'react-dom', 'scheduler'].includes(packageName)) return 'react-vendor';
          if (['framer-motion', 'motion-dom', 'motion-utils'].includes(packageName)) return 'motion-vendor';
          if (packageName === 'three') return 'three-vendor';
          if (scopedPackageName?.startsWith('@react-three/') || packageName === 'three-stdlib') return 'react-three-vendor';
          if (packageName === 'lucide-react') return 'icons';
          if (scopedPackageName?.startsWith('@supabase/')) return 'supabase-vendor';
        },
      },
    },
  },
});
