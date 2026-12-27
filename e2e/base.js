import { expect, test as base } from '@playwright/test'

/**
 * El `test` de los e2e: el de Playwright, sin salida al Supabase de verdad.
 *
 * La app se levanta contra el de mentira (e2e/supabase). Esto es por si la que
 * se prueba apunta al de verdad (con E2E_BASE_URL): que falle, en vez de
 * gastar la cuota de tráfico sin que se note.
 */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(/^https:\/\/\w+\.supabase\.co\//, (route) => route.abort())
    await context.routeWebSocket(/^wss:\/\/\w+\.supabase\.co\//, (ws) => ws.close())
    await use(context)
  }
})
export { expect }
