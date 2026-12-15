import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const APP_BUILD_ID = Date.now().toString(36);
const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');

export default defineConfig({
  base: './',
  define: {
    __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID)
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      manifest: {
        id: './',
        name: 'Court Captain',
        short_name: 'Court Captain',
        description:
          'Mobile-first tennis matchday assistant for team check-ins, smart lineups, live scorecards, and season match tracking.',
        theme_color: '#0B192C',
        background_color: '#0B192C',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          {
            src: './pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: './pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: './pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ['./sw-notifications.js'],
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
        globIgnores: ['**/assets/aistudio/**'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/.*\.(?:js|css)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'jtt-runtime-assets-v1',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module'
      }
    }),
    {
      name: 'inject-og-urls',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
          const ogRsvpImage = PUBLIC_SITE_URL ? `${PUBLIC_SITE_URL}/og-rsvp-v3.jpg` : '../og-rsvp-v3.jpg';
          const ogAppImage = PUBLIC_SITE_URL ? `${PUBLIC_SITE_URL}/og-app-v3.jpg` : './og-app-v3.jpg';
          const ogRsvpUrlTag = PUBLIC_SITE_URL
            ? `<meta property="og:url" content="${PUBLIC_SITE_URL}/rsvp/" />`
            : '';
          const ogAppUrlTag = PUBLIC_SITE_URL
            ? `<meta property="og:url" content="${PUBLIC_SITE_URL}/" />`
            : '';
          let out = html
            .replaceAll('%OG_RSVP_IMAGE%', ogRsvpImage)
            .replaceAll('%OG_APP_IMAGE%', ogAppImage)
            .replaceAll('%OG_RSVP_URL_TAG%', ogRsvpUrlTag)
            .replaceAll('%OG_APP_URL_TAG%', ogAppUrlTag);
          if (ctx.filename?.includes('rsvp')) {
            out = out.replace(/<link\s+rel="manifest"[^>]*>/gi, '');
          }
          return out;
        }
      }
    },
    {
      name: 'emit-version-json',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ buildId: APP_BUILD_ID })
        });
      }
    },
    {
      name: 'strip-pwa-dev-hmr-script',
      apply: 'serve',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          return html.replace(
            /<script id="vite-plugin-pwa:register-dev-sw"[^>]*>[\s\S]*?<\/script>/g,
            ''
          );
        }
      }
    }
  ],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        rsvp: resolve(import.meta.dirname, 'rsvp/index.html')
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30
            },
            {
              name: 'vendor-firebase-firestore',
              test: /node_modules[\\/](firebase[\\/]firestore|@firebase[\\/]firestore)/,
              priority: 25
            },
            {
              name: 'vendor-firebase-auth',
              test: /node_modules[\\/](firebase[\\/]auth|@firebase[\\/]auth)/,
              priority: 20
            },
            {
              name: 'vendor-firebase-core',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
              priority: 10
            }
          ]
        }
      }
    }
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    hmr: false,
    ws: false
  }
});
