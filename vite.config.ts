import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(), 
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon-512.png', 'favicon.ico'],
        workbox: {
          maximumFileSizeToCacheInBytes: 10000000,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'api-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        manifest: {
          short_name: "Sistema Vendas",
          name: "Sistema de Venda - Controle Financeiro Núcleo",
          description: "Controle de vendas, catálogo de produtos, orçamentos e relatórios financeiros de forma integrada e offline.",
          theme_color: "#e91e63",
          background_color: "#0d1117",
          display: "standalone",
          orientation: "portrait",
          start_url: "/",
          icons: [
            {
              src: "/icon-512.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any maskable"
            },
            {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable"
            }
          ]
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      })
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: ['html2canvas', 'jspdf'],
    },
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: {
      'import.meta.env.VITE_SUPERDB_URL': JSON.stringify(process.env.VITE_SUPERDB_URL || process.env.NEXT_PUBLIC_SUPERDB_URL || 'https://auth.superdb.com.br'),
      'import.meta.env.VITE_SUPERDB_ANON_KEY': JSON.stringify(process.env.VITE_SUPERDB_ANON_KEY || process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA'),
      'import.meta.env.VITE_SUPERDB_PROJECT': JSON.stringify(process.env.VITE_SUPERDB_PROJECT || process.env.NEXT_PUBLIC_SUPERDB_PROJECT || 'p_a53c69f4d3'),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || 'https://auth.superdb.com.br'),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA'),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_PROJECT': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_PROJECT || process.env.VITE_SUPERDB_PROJECT || 'p_a53c69f4d3'),
      'process.env.NEXT_PUBLIC_SUPERDB_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || 'https://auth.superdb.com.br'),
      'process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA'),
      'process.env.NEXT_PUBLIC_SUPERDB_PROJECT': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_PROJECT || process.env.VITE_SUPERDB_PROJECT || 'p_a53c69f4d3'),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || 'https://auth.superdb.com.br'),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA'),
      'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || 'https://auth.superdb.com.br'),
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA'),
    },
    build: {
      rollupOptions: {
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
        },
      },
    },
    server: {
      cors: true,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "X-Requested-With, content-type, Authorization, access_token"
      },
      allowedHosts: true as const,
      // Disable HMR and WebSocket to prevent connection errors in cloud sandbox environments
      hmr: false,
      // Disable file watching to save CPU resources in dev container
      watch: null,
    },
  };
});
