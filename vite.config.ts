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
        includeAssets: ['icon-512.png'],
        workbox: {
          maximumFileSizeToCacheInBytes: 10000000,
          // Minimal precache only — zero stall and zero stale JS/HTML trapped in cache
          globPatterns: ['icon-512.png'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              // Never cache SuperDB / Supabase / backend API calls inside the Service Worker;
              // preserves strict real-time RLS security and avoids stale/cached private responses.
              urlPattern: ({ url }) =>
                /\.superdb\.com\.br$/i.test(url.hostname) ||
                /\.supabase\.co$/i.test(url.hostname) ||
                url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              // HTML page navigations (index.html): always fetch fresh version from Vercel first
              urlPattern: ({ request, url }) =>
                request.mode === 'navigate' ||
                url.pathname === '/' ||
                url.pathname === '/index.html',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'pages-network-first-v2',
                networkTimeoutSeconds: 4,
                fetchOptions: {
                  cache: 'no-cache',
                },
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // App JS, CSS, manifest and local assets: always check network first, fallback to cache only offline
              urlPattern: ({ request, url }) =>
                request.destination === 'script' ||
                request.destination === 'style' ||
                request.destination === 'image' ||
                request.destination === 'font' ||
                url.pathname.endsWith('.json') ||
                url.pathname.endsWith('.webmanifest'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'assets-network-first-v2',
                networkTimeoutSeconds: 4,
                fetchOptions: {
                  cache: 'no-cache',
                },
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'google-fonts-network-first-v2',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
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
          orientation: "any",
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
      'import.meta.env.VITE_SUPERDB_URL': JSON.stringify(process.env.VITE_SUPERDB_URL || process.env.NEXT_PUBLIC_SUPERDB_URL || ''),
      'import.meta.env.VITE_SUPERDB_ANON_KEY': JSON.stringify(process.env.VITE_SUPERDB_ANON_KEY || process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || ''),
      'import.meta.env.VITE_SUPERDB_PROJECT': JSON.stringify(process.env.VITE_SUPERDB_PROJECT || process.env.NEXT_PUBLIC_SUPERDB_PROJECT || ''),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || ''),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || ''),
      'import.meta.env.NEXT_PUBLIC_SUPERDB_PROJECT': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_PROJECT || process.env.VITE_SUPERDB_PROJECT || ''),
      'process.env.NEXT_PUBLIC_SUPERDB_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || ''),
      'process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || ''),
      'process.env.NEXT_PUBLIC_SUPERDB_PROJECT': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_PROJECT || process.env.VITE_SUPERDB_PROJECT || ''),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || ''),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || ''),
      'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_URL || process.env.VITE_SUPERDB_URL || ''),
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY || process.env.VITE_SUPERDB_ANON_KEY || ''),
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
