import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Kaikki toimii selaimessa: ei taustapalvelinta. PWA tekee sovelluksesta asennettavan ja offline-käyttöisen.
export default defineConfig({
  // Suhteellinen polku, jotta build toimii myös GitHub Pagesissa alihakemistossa.
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Palkkatarkistin – Vartiointialan TES',
        short_name: 'Palkkatarkistin',
        description: 'Tarkista palkkalaskelmasi Vartiointialan TES:n mukaan. Tiedot pysyvät laitteellasi.',
        lang: 'fi',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f4f1ea',
        theme_color: '#1f3a5f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,json,woff2}'],
      },
    }),
  ],
})
