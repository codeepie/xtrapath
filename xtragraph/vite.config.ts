import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { createAiHandler } from './server/ai.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const api: Plugin = {
    name: 'xtragraph-ai-api',
    configureServer(server) {
      const handler = createAiHandler({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL })
      server.middlewares.use((req, res, next) => { void handler(req, res).then(handled => { if (!handled) next() }).catch(next) })
    },
    configurePreviewServer(server) {
      const handler = createAiHandler({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL })
      server.middlewares.use((req, res, next) => { void handler(req, res).then(handled => { if (!handled) next() }).catch(next) })
    },
  }
  return {
    base: './',
    plugins: [react(), api],
    build: {
      rolldownOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/three')) return 'vendor-three'
            if (id.includes('node_modules/mathjs')) return 'vendor-mathjs'
            if (id.includes('node_modules/katex')) return 'vendor-katex'
          }
        }
      }
    }
  }
})
