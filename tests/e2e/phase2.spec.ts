import { expect, type Page, type Request } from '@playwright/test';
import { RECORDINGS } from '../../src/recordings';
import { sse } from '../sse';
import { test } from './base';

const KEY = 'sk-ant-api03-falsa-para-pruebas';
const API = 'https://api.anthropic.com/**';
const STORE = RECORDINGS.find((r) => r.id === 'store')?.text ?? '';

const card = (page: Page, name: string) => page.locator(`[data-table="${name}"]`);
const status = (page: Page) => page.getByRole('status');
const box = (page: Page) => page.getByLabel('Tu mensaje');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const idle = (page: Page) => expect(status(page)).toHaveText('Listo', { timeout: 20_000 });
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/capturas/${project}-${name}.png` });

/** Responde como la API, sin salir a la red. Devuelve los pedidos recibidos. */
async function mockApi(page: Page, answers: string[]) {
  const bodies: { model: string; messages: { role: string; content: string }[] }[] = [];
  await page.route(API, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: sse(answers.shift() ?? 'SAY Listo.') });
  });
  return bodies;
}

async function connect(page: Page, remember = false) {
  await button(page, 'Usar mi clave').click();
  await page.getByLabel('Clave de la API').fill(KEY);
  if (remember) await page.getByLabel('Guardarla en este equipo').check();
  await button(page, 'Conectar').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function send(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press('Enter');
}

const quick = (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' });

test('sin clave abre la demostración grabada y lo dice', async ({ page }, info) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && !/^(data|blob):/.test(r.url())) external.push(r.url());
  });
  await page.goto('/');
  await expect(status(page)).toHaveText('Pensando');
  await expect(page.getByText('Estas respuestas son grabadas')).toBeVisible();
  await expect(status(page)).toHaveText('Dibujando');
  await expect(card(page, 'mascota')).toBeVisible();
  await shot(page, info.project.name, 'demo-dibujando');
  await idle(page);
  await page.waitForTimeout(900);
  await shot(page, info.project.name, 'demo');
  await button(page, 'Siguiente turno').click();
  await expect(card(page, 'dosis')).toBeVisible({ timeout: 10_000 });
  await idle(page);
  await button(page, 'Siguiente turno').click();
  await expect(card(page, 'telefono')).toBeVisible({ timeout: 10_000 });
  await idle(page);
  await expect(button(page, 'Repetir')).toBeVisible();
  expect(external).toEqual([]);
  // La demostración no se guarda como si fuera un proyecto.
  expect(await page.evaluate(() => localStorage.getItem('entabla:proyecto'))).toBeNull();
});

test('crea una tienda, pide tres cambios, deshace uno y sigue; al recargar continúa', async ({ page }, info) => {
  await quick(page);
  const bodies = await mockApi(page, [
    STORE,
    'SAY Agrego marcas.\nTABLE marca\nCOL marca.id bigint PK',
    'SAY Agrego cupones.\nTABLE cupon\nCOL cupon.id bigint PK',
    'SAY Agrego reseñas.\nTABLE resena\nCOL resena.id bigint PK',
    'SAY Agrego envíos.\nTABLE envio\nCOL envio.id bigint PK\nCOL envio.pedido_id bigint NN\nREF envio.pedido_id > pedido.id\nASK ¿Un pedido puede tener varios envíos?',
    'SAY Sigo donde quedamos.',
  ]);
  await page.goto('/');
  await connect(page);
  await expect(page.locator('[data-table]')).toHaveCount(0);
  await send(page, 'una tienda online');
  await expect(card(page, 'pedido_detalle')).toBeVisible();
  await idle(page);
  for (const [text, table] of [['agrega marcas', 'marca'], ['agrega cupones', 'cupon'], ['agrega reseñas', 'resena']] as const) {
    await send(page, text);
    await expect(card(page, table)).toBeVisible();
    await idle(page);
  }
  await button(page, 'Deshacer').click();
  await expect(card(page, 'resena')).toHaveCount(0);
  await send(page, 'agrega envíos');
  await expect(card(page, 'envio')).toBeVisible();
  await idle(page);
  await expect(page.locator('[data-table]')).toHaveCount(8);
  const last = bodies.at(-1)?.messages.at(-1)?.content ?? '';
  expect(last).toContain('usé Deshacer');
  expect(last).toContain('TABLE cupon');
  expect(last).not.toContain('resena');
  await page.waitForTimeout(300);
  await shot(page, info.project.name, 'conversacion');

  await box(page).fill('un borrador');
  await page.reload();
  await expect(page.locator('[data-table]')).toHaveCount(8);
  await expect(box(page)).toHaveValue('un borrador');
  await expect(page.getByText('Agrego envíos.')).toBeVisible();
  await send(page, 'sigue');
  await expect(page.getByText('Sigo donde quedamos.')).toBeVisible();
  expect(bodies.at(-1)?.messages.length).toBeGreaterThan(8);
});

test('la clave solo viaja a la API y no queda donde no debe', async ({ page, context }) => {
  await quick(page);
  const requests: Request[] = [];
  const logs: string[] = [];
  page.on('request', (r) => requests.push(r));
  page.on('console', (m) => logs.push(m.text()));
  page.on('pageerror', (e) => logs.push(String(e)));
  await mockApi(page, [STORE]);
  await page.goto('/');
  await connect(page);
  await send(page, 'una tienda');
  await expect(card(page, 'producto')).toBeVisible();
  await idle(page);
  // También con un error de la API que devuelve la clave en su mensaje.
  await page.unroute(API);
  await page.route(API, (route) =>
    route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: { type: 'error', error: { type: 'authentication_error', message: `bad ${KEY}` } } }),
  );
  await send(page, 'otra cosa');
  await expect(page.getByText('Claude no aceptó la clave')).toBeVisible();
  await expect(box(page)).toHaveValue('otra cosa');

  let sent = 0;
  for (const r of requests) {
    expect(r.url()).not.toContain('sk-ant');
    expect(r.postData() ?? '').not.toContain('sk-ant');
    const headers = await r.allHeaders();
    if (new URL(r.url()).hostname === 'api.anthropic.com') {
      if (headers.authorization === `Bearer ${KEY}`) sent++;
    } else expect(JSON.stringify(headers)).not.toContain('sk-ant');
  }
  expect(sent).toBe(2);
  expect(logs.join('\n')).not.toContain('sk-ant');
  const stored = () => page.evaluate(() => ({ local: JSON.stringify({ ...localStorage }), session: { ...sessionStorage } }));
  expect((await stored()).local).not.toContain('sk-ant');
  // Además de la clave, la pestaña solo recuerda qué proyecto tiene abierto.
  expect((await stored()).session).toEqual({ 'entabla:clave': KEY, 'entabla:abierto': expect.stringMatching(/^[\da-f-]{36}$/) });
  expect(await context.cookies()).toEqual([]);
  await button(page, 'Ver SQL').click();
  await page.getByRole('banner').getByRole('button', { name: 'Ajustes' }).click();
  await expect(page.getByTestId('usage')).toContainText('de entrada');
  expect(await page.content()).not.toContain('sk-ant');

  // Otra pestaña no la recibe, y el botón la borra.
  const other = await context.newPage();
  await other.goto('/');
  expect(await other.evaluate(() => Object.keys(sessionStorage))).toEqual(['entabla:abierto']);
  await expect(other.getByText('Falta tu clave de Claude')).toBeVisible();
  await button(page, 'Borrar la clave').click();
  expect(Object.keys((await stored()).session)).toEqual(['entabla:abierto']);
  await expect(page.getByLabel('Clave de la API')).toHaveValue('');
});

test('guardar la clave en el equipo es opcional y se puede borrar', async ({ page, context }) => {
  await quick(page);
  await page.goto('/');
  await connect(page, true);
  const other = await context.newPage();
  await other.goto('/');
  await expect(button(other, 'Usar mi clave')).toHaveCount(0);
  await other.getByRole('banner').getByRole('button', { name: 'Ajustes' }).click();
  await expect(other.getByText('guardada en este equipo')).toBeVisible();
  await button(other, 'Borrar la clave').click();
  expect(await other.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('sk-ant');
});

test('la pantalla de la clave valida el formato y no pierde el mensaje', async ({ page }, info) => {
  await quick(page);
  await page.goto('/');
  await send(page, 'una tienda online');
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(dialog).toContainText('Crea una clave exclusiva para Entabla');
  await expect(dialog.getByLabel('Clave de la API')).toBeFocused();
  await shot(page, info.project.name, 'clave');
  await dialog.getByLabel('Clave de la API').fill('hola');
  await dialog.getByLabel('Clave de la API').press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('sk-ant-');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(box(page)).toHaveValue('una tienda online');
});

test('Parar cancela la llamada mientras piensa y el dibujo mientras dibuja', async ({ page }) => {
  await page.route(API, () => undefined); // La respuesta nunca llega.
  const sent = page.waitForRequest(API);
  const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('api.anthropic.com'));
  await page.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
  await page.goto('/');
  await send(page, 'una tienda');
  await expect(status(page)).toHaveText('Pensando');
  await sent;
  await button(page, 'Parar').click();
  await failed;
  await idle(page);
  await expect(page.getByText('Detuviste la respuesta.')).toBeVisible();
  await expect(box(page)).toHaveValue('una tienda');

  await page.unroute(API);
  await mockApi(page, [STORE]);
  await box(page).press('Enter');
  await expect(card(page, 'categoria')).toBeVisible({ timeout: 10_000 });
  await button(page, 'Parar').click();
  await idle(page);
  const count = await page.locator('[data-table]').count();
  expect(count).toBeLessThan(5);
  await page.waitForTimeout(500);
  await expect(page.locator('[data-table]')).toHaveCount(count);
  await button(page, 'Deshacer').click();
  await expect(page.locator('[data-table]')).toHaveCount(0);
});

test('los nombres que manda Claude se muestran como texto', async ({ page }) => {
  await quick(page);
  await mockApi(page, ['SAY <img src=x onerror="window.pwned=1"> hola\nTABLE <b>malo</b>\nCOL a.id <script>\nTABLE bueno']);
  await page.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
  await page.goto('/');
  await send(page, 'algo');
  await expect(page.getByText('<img src=x')).toBeVisible();
  await expect(card(page, 'bueno')).toBeVisible();
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
});

test('la nube se mueve, vuela hacia las tablas y no bloquea los clics', async ({ page }) => {
  await page.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
  await mockApi(page, [STORE]);
  await page.goto('/');
  // Píxeles pintados dentro del diagrama: solo aparecen cuando hay partículas volando.
  const painted = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      const stage = (document.querySelector('main') as HTMLElement).getBoundingClientRect();
      const scale = canvas.width / innerWidth;
      const { data } = (canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(
        (stage.left + 20) * scale, (stage.top + 20) * scale, (stage.width - 40) * scale, (stage.height - 40) * scale);
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
      return n;
    });
  await page.waitForTimeout(300);
  expect(await painted()).toBe(0);
  await send(page, 'una tienda');
  await expect.poll(painted, { intervals: [60], timeout: 8000 }).toBeGreaterThan(50);
  await idle(page);
  await expect.poll(painted, { timeout: 4000 }).toBe(0);

  await quick(page);
  const image = () => page.evaluate(() => (document.querySelector('canvas') as HTMLCanvasElement).toDataURL());
  await page.waitForTimeout(100);
  const still = await image();
  await page.waitForTimeout(200);
  expect(await image()).toBe(still);
});
