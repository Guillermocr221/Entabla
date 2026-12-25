import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { sse } from '../sse';
import { test } from './base';

const KEY = 'sk-ant-api03-falsa-para-pruebas';

/** Sin animaciones, para no medir contrastes a mitad de un fundido. */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

const card = (page: Page, name: string) => page.locator(`[data-table="${name}"]`);

async function connect(page: Page) {
  await page.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
}

test.describe('interfaz en inglés', () => {
  test.use({ locale: 'en-US' });

  test('sigue el idioma del navegador, también en la demostración y en lo que recibe Claude', async ({ page }) => {
    let body = '';
    await page.route('https://api.anthropic.com/**', (route) => {
      body = route.request().postData() ?? '';
      return route.fulfill({
        contentType: 'text/event-stream',
        headers: { 'access-control-allow-origin': '*' },
        body: sse('SAY Here are the clients.\nTABLE client\nCOL client.id bigint PK'),
      });
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(card(page, 'pet')).toBeVisible();
    await expect(page.getByTestId('summary')).toHaveText('4 tables, 3 relationships');
    await page.getByRole('button', { name: 'Use my key' }).click();
    await page.getByLabel('API key').fill(KEY);
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByLabel('Your message').fill('clients');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(card(page, 'client')).toBeVisible();
    expect(body).toContain('You are a relational database modeler');
    expect(body).not.toContain('Eres un modelador');
  });

  test('ningún texto queda en español', async ({ page }) => {
    await page.goto('/');
    await expect(card(page, 'pet')).toBeVisible();
    const spanish = /[áéíóúñ¿¡]|\b(de|la|el|tu|los|una|para|con)\b/i;
    const check = async () => {
      const text = await page.evaluate(() => {
        const names = [...document.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap((e) =>
          ['aria-label', 'title', 'placeholder'].map((a) => e.getAttribute(a) ?? ''),
        );
        const copy = document.body.cloneNode(true) as HTMLElement;
        // El selector de idioma nombra cada idioma en el suyo. El botón de desarrollo no se publica.
        copy.querySelectorAll('option[lang], script').forEach((e) => e.remove());
        return [copy.innerText, ...names].join('\n').replace('Language (Idioma)', '');
      });
      expect(text.split('\n').filter((line) => spanish.test(line))).toEqual([]);
    };
    await check();
    await page.getByRole('button', { name: 'View SQL' }).click();
    await page.getByLabel('Format').selectOption('mysql');
    await check();
    await page.getByRole('button', { name: 'Settings' }).first().click();
    await check();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: /^Projects/ }).click();
    await check();
  });
});

test('el idioma se cambia en Ajustes, se recuerda y no pierde el diseño', async ({ page }) => {
  await connect(page);
  await page.route('https://api.anthropic.com/**', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      headers: { 'access-control-allow-origin': '*' },
      body: sse('SAY Va.\nTABLE cliente\nCOL cliente.id bigint PK'),
    }),
  );
  await page.goto('/');
  await page.getByLabel('Tu mensaje').fill('clientes');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(card(page, 'cliente')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByLabel('Idioma').focus();
  await page.getByLabel('Idioma').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByLabel('Language')).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(card(page, 'cliente')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Your message')).toBeVisible();
  await expect(card(page, 'cliente')).toBeVisible();
});

test('si la conversación encoge, lo último sigue a la vista', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Siguiente turno' })).toBeEnabled();
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 800 };
  await page.setViewportSize({ width, height: height - 50 });
  await expect(page.locator('[data-kind="ask"]')).toBeInViewport({ ratio: 0.9 });
});

test('en la demostración, cambiar el idioma la empieza de nuevo en ese idioma', async ({ page }) => {
  await page.goto('/');
  await expect(card(page, 'mascota')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByLabel('Idioma').selectOption('en');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(card(page, 'pet')).toBeVisible();
  await expect(card(page, 'mascota')).toHaveCount(0);
});

test('todo el diagrama se puede usar con el teclado', async ({ page }) => {
  await page.goto('/');
  await expect(card(page, 'cita')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Siguiente turno' })).toBeEnabled();
  const table = card(page, 'mascota').getByRole('button', { name: 'mascota', exact: true });
  // Se llega con el tabulador, no solo con un clic.
  for (let i = 0; i < 40 && !(await table.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(table).toBeFocused();
  await expect(table).toHaveAccessibleDescription(/flechas/);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const column = page.getByRole('button', { name: 'FK propietario_id bigint apunta a propietario.id' });
  await expect(column).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByLabel('Nuevo nombre').fill('dueno_id');
  await page.keyboard.press('Enter');
  // El foco sigue en la misma fila, ahora con otro nombre.
  await expect(page.getByRole('button', { name: 'FK dueno_id bigint apunta a propietario.id' })).toBeFocused();

  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(table).toBeFocused();
  await page.keyboard.press('Space');
  await page.getByLabel('Nuevo nombre').fill('animal');
  await page.keyboard.press('Enter');
  const renamed = card(page, 'animal').getByRole('button', { name: 'animal', exact: true });
  await expect(renamed).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(renamed).toBeFocused();

  const before = await card(page, 'animal').boundingBox();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await card(page, 'animal').boundingBox())?.y).toBeGreaterThan((before?.y ?? 0) + 5);

  // Enfocar una tabla fuera de la vista la trae, sin descolocar la página.
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Acercar' }).click();
  await renamed.focus();
  const other = card(page, 'cita').getByRole('button', { name: 'cita', exact: true });
  await page.keyboard.press('Tab');
  await expect(other).toBeFocused();
  await expect(other).toBeInViewport({ ratio: 0.99 });
  expect(
    await page.evaluate(() => [...document.querySelectorAll('main, main *, body, #root > div, #root > div > div')].filter((e) => e.scrollTop || e.scrollLeft).length),
  ).toBe(0);
});

test('axe no encuentra problemas en ninguna pantalla', async ({ page }) => {
  const audit = async (where: string) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(
      violations.map((v) => `${where}: ${v.id} (${v.help}) ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any.map((a) => a.message).join(' ')}`).slice(0, 4).join(' | ')}`),
    ).toEqual([]);
  };
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Siguiente turno' })).toBeEnabled();
  await audit('demostración');
  await page.getByRole('button', { name: 'Ver SQL' }).click();
  await page.getByLabel('Formato').selectOption('mysql');
  await audit('exportar');
  await page.getByRole('button', { name: 'Ver SQL' }).click();
  await page.getByRole('button', { name: 'Usar mi clave' }).click();
  await page.getByLabel('Clave de la API').fill('mal');
  await page.getByRole('button', { name: 'Conectar' }).click();
  await audit('clave');
  await page.getByLabel('Clave de la API').fill(KEY);
  await page.getByRole('button', { name: 'Conectar' }).click();
  await expect(page.getByTestId('summary')).toHaveText('Lienzo en blanco');
  await audit('lienzo vacío');
  await page.route('https://api.anthropic.com/**', (route) => route.abort());
  await page.getByLabel('Tu mensaje').fill('clientes');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.locator('[data-kind="error"]')).toBeVisible({ timeout: 20_000 });
  await audit('error');
  await page.getByRole('button', { name: /^Proyectos/ }).click();
  await audit('proyectos');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit('micrófono');
});
