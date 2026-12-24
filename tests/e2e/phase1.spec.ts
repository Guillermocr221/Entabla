import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { test } from './base';

const cards = (page: Page) => page.locator('[data-table]');
const card = (page: Page, name: string) => page.locator(`[data-table="${name}"]`);
const lines = (page: Page) => page.locator('[data-ref]');
const status = (page: Page) => page.getByRole('status');
const undo = (page: Page) => page.getByRole('button', { name: 'Deshacer' });

const CLINIC = ['propietario', 'veterinario', 'mascota', 'cita'];
const STORE = ['cliente', 'categoria', 'producto', 'pedido', 'pedido_detalle'];

async function play(page: Page, which: 'clínica' | 'tienda', wait = true) {
  const replay = page.getByRole('button', { name: `Reproducir ${which}` });
  if (!(await replay.isVisible())) await page.getByText('Desarrollo: turnos grabados').click();
  await replay.click();
  if (wait) await expect(status(page)).toHaveText('Listo', { timeout: 15_000 });
}

const names = (page: Page) => cards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-table')));

/** Espera a que terminen las animaciones de posición y encuadre. */
async function settle(page: Page) {
  const read = () => cards(page).evaluateAll((els) => els.map((e) => Object.values(e.getBoundingClientRect().toJSON()).join()).join('|'));
  let before = '';
  await expect(async () => {
    const now = await read();
    const same = now === before;
    before = now;
    expect(same).toBe(true);
  }).toPass({ intervals: [120], timeout: 8000 });
}

/** Posición dentro del diagrama, sin contar el desplazamiento ni el zoom del lienzo. */
const flowPosition = (page: Page, name: string) =>
  page.locator(`.react-flow__node[data-id="${name}"]`).evaluate((e) => (e as HTMLElement).style.transform);

const boxOf = async (page: Page, name: string) => {
  const box = await card(page, name).boundingBox();
  if (!box) throw new Error(`sin tarjeta: ${name}`);
  return box;
};

async function dragCard(page: Page, name: string, dx: number, dy: number) {
  const box = await boxOf(page, name);
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + 8 + dy, { steps: 6 });
  await page.mouse.up();
}

/** Para las pruebas que no miran la animación: el resultado aparece sin esperas. */
async function skipMotion(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
  });
  (page as Page & { problems?: string[] }).problems = problems;
  // Con clave la app abre en blanco, sin la demostración. Aquí nada llama a la API.
  await page.addInitScript(() => sessionStorage.setItem('entabla:clave', 'sk-ant-api03-falsa-para-pruebas'));
  await page.goto('/');
});

test.afterEach(({ page }) => {
  expect((page as Page & { problems?: string[] }).problems).toEqual([]);
});

test('el turno grabado se dibuja progresivamente', async ({ page }, info) => {
  await expect(page.getByTestId('summary')).toHaveText('Lienzo en blanco');
  await page.evaluate(() => {
    const counts: number[] = [];
    (window as unknown as { counts: number[] }).counts = counts;
    new MutationObserver(() => {
      const n = document.querySelectorAll('[data-column]').length;
      if (counts.at(-1) !== n) counts.push(n);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await play(page, 'clínica', false);
  await expect(status(page)).toHaveText('Dibujando');
  await expect(undo(page)).toBeDisabled();
  await expect(status(page)).toHaveText('Listo', { timeout: 15_000 });

  const counts = await page.evaluate(() => (window as unknown as { counts: number[] }).counts);
  expect(counts.filter((n) => n > 0)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  expect(await names(page)).toEqual(CLINIC);
  await expect(lines(page)).toHaveCount(3);
  await expect(page.getByTestId('summary')).toHaveText('4 tablas, 3 relaciones');
  await expect(page.getByText('Empiezo por los dueños')).toBeVisible();
  await expect(card(page, 'cita').locator('[data-column="mascota_id"]')).toContainText('FK');
  await expect(card(page, 'cita').locator('[data-column="motivo"]')).toContainText('motivo?');

  // Al terminar, todo el diagrama cabe en el lienzo.
  await settle(page);
  const stage = await page.getByRole('main').boundingBox();
  for (const name of CLINIC) {
    const b = await boxOf(page, name);
    expect(b.x).toBeGreaterThanOrEqual(stage?.x ?? 0);
    expect(b.x + b.width).toBeLessThanOrEqual((stage?.x ?? 0) + (stage?.width ?? 0));
    expect(b.y).toBeGreaterThanOrEqual(stage?.y ?? 0);
    expect(b.y + b.height).toBeLessThanOrEqual((stage?.y ?? 0) + (stage?.height ?? 0));
  }
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-clinica.png` });
});

test('deshacer y rehacer mueven el turno completo', async ({ page }, info) => {
  await skipMotion(page);
  await play(page, 'clínica');
  await play(page, 'tienda');
  expect(await names(page)).toEqual(STORE);
  await settle(page);
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-tienda.png` });

  await undo(page).click();
  expect(await names(page)).toEqual(CLINIC);
  await undo(page).click();
  await expect(cards(page)).toHaveCount(0);
  await expect(undo(page)).toBeDisabled();
  await page.keyboard.press('Control+Shift+Z');
  await page.keyboard.press('Control+Shift+Z');
  expect(await names(page)).toEqual(STORE);
  await page.keyboard.press('Control+Z');
  expect(await names(page)).toEqual(CLINIC);
  await page.getByRole('button', { name: 'En blanco' }).click();
  await expect(cards(page)).toHaveCount(0);
  await undo(page).click();
  expect(await names(page)).toEqual(CLINIC);
});

test('los cambios quedan resaltados hasta el turno siguiente', async ({ page }) => {
  await play(page, 'clínica');
  await expect(page.locator('[data-table][data-hot]')).toHaveCount(4);
  // Repetir el mismo turno no cambia nada: quita los resaltados y no suma un paso de deshacer.
  await play(page, 'clínica');
  await expect(page.locator('[data-hot]')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(4);
  await undo(page).click();
  await expect(cards(page)).toHaveCount(0);
});

test('una tabla arrastrada no se mueve sola hasta pulsar Ordenar', async ({ page }) => {
  await play(page, 'clínica');
  await settle(page);
  const original = await flowPosition(page, 'cita');
  await dragCard(page, 'cita', -30, 60);
  await settle(page);
  const dragged = await flowPosition(page, 'cita');
  expect(dragged).not.toBe(original);

  // Renombrar otra tabla recalcula el orden, pero no toca la fijada. Deshacer tampoco.
  await page.getByRole('button', { name: 'Encuadrar' }).click();
  await settle(page);
  await card(page, 'mascota').getByRole('heading').locator('span').dblclick();
  await page.getByLabel('Nuevo nombre').fill('Animal pequeño');
  await page.keyboard.press('Enter');
  await expect(card(page, 'animal_pequeno')).toBeVisible();
  await expect(lines(page)).toHaveCount(3);
  await settle(page);
  expect(await flowPosition(page, 'cita')).toBe(dragged);
  await undo(page).click();
  await expect(card(page, 'mascota')).toBeVisible();
  await settle(page);
  expect(await flowPosition(page, 'cita')).toBe(dragged);

  await page.getByRole('button', { name: 'Ordenar' }).click();
  await settle(page);
  expect(await flowPosition(page, 'cita')).toBe(original);
});

test('doble clic renombra una columna; Escape cancela', async ({ page }) => {
  await skipMotion(page);
  await play(page, 'clínica');
  await settle(page);
  const cell = (name: string) => card(page, 'propietario').locator(`[data-column="${name}"]`);
  await cell('nombre').getByText('nombre').dblclick();
  await page.keyboard.type('otro');
  await page.keyboard.press('Escape');
  await expect(cell('nombre')).toBeVisible();
  await cell('nombre').getByText('nombre').dblclick();
  await page.getByLabel('Nuevo nombre').fill('apellido');
  await page.keyboard.press('Enter');
  await expect(cell('apellido')).toBeVisible();
  await expect(cell('nombre')).toHaveCount(0);
});

test('el encuadre automático se detiene al mover el lienzo y vuelve con Encuadrar', async ({ page }) => {
  await play(page, 'clínica');
  await settle(page);
  const before = await boxOf(page, 'cita');
  const stage = await page.getByRole('main').boundingBox();
  if (!stage) throw new Error('sin lienzo');
  await page.mouse.move(stage.x + 10, stage.y + 60);
  await page.mouse.down();
  await page.mouse.move(stage.x + 70, stage.y + 100, { steps: 5 });
  await page.mouse.up();
  await settle(page);
  expect((await boxOf(page, 'cita')).x).toBeCloseTo(before.x + 60, -1);
  await page.getByRole('button', { name: 'Encuadrar' }).click();
  await settle(page);
  expect((await boxOf(page, 'cita')).x).toBeCloseTo(before.x, 0);
});

test('exporta en los tres formatos', async ({ page }, info) => {
  await skipMotion(page);
  await play(page, 'tienda');
  await page.getByRole('button', { name: 'Ver SQL' }).click();
  const panel = page.getByRole('region', { name: 'Esquema exportado' });
  await expect(panel).toContainText('CREATE TABLE "producto"');
  await panel.getByLabel('Formato').selectOption('MySQL');
  await expect(panel).toContainText('AUTO_INCREMENT');
  await expect(panel).toContainText('MySQL guarda las fechas sin zona horaria.');
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-sql.png` });
  await panel.getByLabel('Formato').selectOption('DBML');
  await expect(panel).toContainText('Ref: "pedido"."cliente_id" > "cliente"."id"');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Descargar' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('esquema.dbml');
  expect(await readFile(await file.path(), 'utf8')).toContain('Table "producto"');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('con movimiento reducido el resultado aparece sin esperas', async ({ page }) => {
  await skipMotion(page);
  const start = Date.now();
  await play(page, 'tienda');
  expect(Date.now() - start).toBeLessThan(2500);
  expect(await names(page)).toEqual(STORE);
});
