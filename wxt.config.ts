import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'TruthLens',
    description: 'Verify news claims and page content against public evidence.',
    permissions: ['sidePanel', 'storage', 'activeTab', 'tabs'],
    host_permissions: [
      'https://*.wikipedia.org/*',
      'https://factchecktools.googleapis.com/*',
      'https://api.gdeltproject.org/*',
      'https://api.groq.com/*',
      'https://generativelanguage.googleapis.com/*',
      'https://api.openai.com/*',
      'https://openrouter.ai/*',
      'http://localhost/*',
    ],
    optional_host_permissions: ['https://*/*'],
    action: {
      default_title: 'Open TruthLens',
    },
  },
});
