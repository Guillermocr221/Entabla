import { expect } from '@playwright/test';
import { sse } from '../sse';
import { test } from './base';

test('la compilación de producción funciona con su política de seguridad', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('https://api.anthropic.com/**', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      headers: { 'access-control-allow-origin': '*' },
      body: sse('SAY Va.\nTABLE cliente\nCOL cliente.id bigint PK'),
    }),
  );
  await page.goto('/prod/');
  await expect(page.locator('[data-table="mascota"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Desarrollo')).toHaveCount(0);
  await page.getByRole('button', { name: 'Usar mi clave' }).click();
  await page.getByLabel('Clave de la API').fill('sk-ant-api03-falsa-para-pruebas');
  await page.getByRole('button', { name: 'Conectar' }).click();
  await page.getByLabel('Tu mensaje').fill('clientes');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.locator('[data-table="cliente"]')).toBeVisible();
  const font = await page.evaluate(async () => (await document.fonts.ready) && document.fonts.check('16px "Inter Variable"'));
  expect(font).toBe(true);
  expect(problems).toEqual([]);

  // Fuera de la API de Claude no se puede enviar nada, ni ejecutar scripts insertados.
  const blocked = await page.evaluate(async () => {
    const other = await fetch('https://example.com/').then(() => 'pasó', () => 'bloqueado');
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
    return { other, injected: 'injected' in window };
  });
  expect(blocked).toEqual({ other: 'bloqueado', injected: false });
  expect(problems.join()).toContain('Content Security Policy');
});
