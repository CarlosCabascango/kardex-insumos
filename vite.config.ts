import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Kardex de Insumos Médicos',
        short_name: 'Kardex',
        description: 'Control de insumos médicos para ambulancias y bodegas',
        lang: 'es',
        theme_color: '#b91c1c',
        background_color: '#f8fafc',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // Notificaciones push (public/push-sw.js)
        importScripts: ['/push-sw.js'],
        // Los datos siempre vienen de Supabase en línea; solo se cachea la app.
        runtimeCaching: [],
      },
    }),
  ],
})
