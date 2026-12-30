import fs from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Writes the Help page's questions and answers into the built site as help-faq.json, so the
// server can hand them to search engines (backend/src/routes/site.js). One source: src/data/helpTopics.json.
const helpFaq = () => ({
  name: 'nestnbest-help-faq',
  generateBundle() {
    const topics = JSON.parse(fs.readFileSync(new URL('./src/data/helpTopics.json', import.meta.url), 'utf8'))
    const items = topics.flatMap((topic) => topic.items.map(({ q, a }) => ({ q, a })))
    this.emitFile({ type: 'asset', fileName: 'help-faq.json', source: JSON.stringify(items) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), helpFaq()],
  server: {
    // Forward API calls to the backend while developing
    proxy: {
      '/api': 'http://localhost:5000',
      '/uploads': 'http://localhost:5000',
      '/sitemap.xml': 'http://localhost:5000',
      '/robots.txt': 'http://localhost:5000',
    },
  },
})
