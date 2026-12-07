import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'
import viteConfig from './vite.config.js'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      exclude: [...configDefaults.exclude, 'e2e/*'],
      root: fileURLToPath(new URL('./', import.meta.url)),
      // Valores de mentira para que los módulos que crean el cliente de
      // Supabase se puedan importar sin .env (en CI, por ejemplo). Ningún
      // test llama a la red: los que lo necesitan lo simulan.
      env: {
        VITE_BASE_SUPABASE_URL: process.env.VITE_BASE_SUPABASE_URL || 'http://localhost:54321',
        VITE_BASE_SUPABASE_KEY: process.env.VITE_BASE_SUPABASE_KEY || 'clave-de-prueba'
      }
    }
  })
)
