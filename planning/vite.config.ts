import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// En dev, sert /api/agenda avec la même fonction que sur Vercel
// (FAC_ICS_URL et GOOGLE_ICS_URL lues dans l'environnement).
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api/agenda', async (req, res) => {
        const mod = await server.ssrLoadModule('/api/agenda.ts');
        await mod.default(req, res);
      });
    },
  };
}

export default defineConfig({
  // BASE=/Site-web/app/ pour la version GitHub Pages ; '/' pour Vercel.
  base: process.env.BASE ?? '/',
  plugins: [
    react(),
    tailwindcss(),
    devApi(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Planning',
        short_name: 'Planning',
        description: 'Mon planning perso : cours, sport, repas, trajets.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0d0c12',
        theme_color: '#0d0c12',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});
