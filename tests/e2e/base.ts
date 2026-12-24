import { test as base } from '@playwright/test';

/** Las pruebas no hablan en voz alta. Las de voz ponen su propio navegador simulado. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      if (!localStorage.getItem('entabla:voz')) localStorage.setItem('entabla:voz', '{"replies":false}');
    });
    await use(context);
  },
});
