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
    browser_specific_settings: {
      gecko: {
        data_collection_permissions: {
          required: ['searchTerms', 'websiteContent'],
        },
      },
    },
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
      'http://127.0.0.1/*',
    ],
    optional_host_permissions: ['https://*/*'],
    action: {
      default_title: 'Open TruthLens',
    },
  },
});
