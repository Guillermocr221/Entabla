import { readFile } from 'node:fs/promises';
import { type BrowserContext, expect, type Page } from '@playwright/test';
import { sse } from '../sse';
import { test } from './base';

const KEY = 'sk-ant-api03-falsa-para-pruebas';

/** Conecta la clave y contesta cada pedido con la tabla que nombra su última palabra. */
async function connect(context: BrowserContext) {
  const requests: string[] = [];
  await context.route('https://api.anthropic.com/**', async (route) => {
    const content = route.request().postDataJSON().messages.at(-1).content as string;
    requests.push(JSON.stringify(route.request().postDataJSON().messages));
    const table = content.trim().split(/\s+/).at(-1);
    await route.fulfill({
      contentType: 'text/event-stream',
      headers: { 'access-control-allow-origin': '*' },
      body: sse(`SAY Agrego ${table}.\nTABLE ${table}\nCOL ${table}.id bigint PK`),
    });
  });
  await context.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
  return requests;
}

async function ask(page: Page, text: string) {
  await page.getByLabel('Tu mensaje').fill(text);
  await page.keyboard.press('Enter');
  await expect(table(page, text.split(' ').at(-1) as string)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible();
}

const table = (page: Page, name: string) => page.locator(`[data-table="${name}"]`);
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Proyectos' });
const projects = (page: Page) => page.getByRole('button', { name: /^Proyectos:/ });
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/capturas/${project}-${name}.png` });

/** Todo lo que hay en IndexedDB, ya guardado. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ id: string; title: string; data: string }[]>((resolve) => {
        const open = indexedDB.open('entabla');
        open.onsuccess = () => {
          const all = open.result.transaction('projects').objectStore('projects').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result);
          };
        };
      }),
  );

test('varios proyectos: cierro, vuelvo y continúo cada uno donde lo dejé', async ({ context, page }, info) => {
  const requests = await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await projects(page).click();
  await dialog(page).getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(table(page, 'producto')).toHaveCount(0);
  await ask(page, 'un hotel con reserva');
  await projects(page).click();
  await dialog(page).getByLabel('Nombre del proyecto').fill('Hotel Central');
  await expect(dialog(page).getByRole('button', { name: /^una tienda con producto/ })).toContainText('1 tabla');
  await shot(page, info.project.name, 'proyectos');
  await page.keyboard.press('Escape');
  await expect(projects(page)).toHaveText('Hotel Central');
  await page.getByLabel('Tu mensaje').fill('a medias');
  await page.close();

  const again = await context.newPage();
  await again.goto('/');
  // La pestaña que se cierra puede retener la base un momento.
  await expect(projects(again)).toHaveText('Hotel Central', { timeout: 15_000 });
  await expect(table(again, 'reserva')).toBeVisible();
  await expect(again.getByLabel('Tu mensaje')).toHaveValue('a medias');
  await projects(again).click();
  await dialog(again).getByRole('button', { name: /^una tienda con producto/ }).click();
  await expect(table(again, 'producto')).toBeVisible();
  await expect(table(again, 'reserva')).toHaveCount(0);
  await expect(again.getByRole('log')).toContainText('Agrego producto.');
  await expect(again.getByLabel('Tu mensaje')).toHaveValue('');
  await ask(again, 'suma la marca');
  // Claude recibe la conversación de este proyecto y nada del otro.
  expect(requests.at(-1)).toContain('una tienda con producto');
  expect(requests.at(-1)).not.toContain('reserva');
});

test('descargo un proyecto y lo continúo en otro equipo, sin la clave', async ({ context, page, browser }, info) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await ask(page, 'suma la marca');
  await page.getByLabel('Tu mensaje').fill('borrador privado');
  await projects(page).click();
  const downloading = page.waitForEvent('download');
  await dialog(page).getByRole('button', { name: 'Descargar proyecto' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('una-tienda-con-producto.entabla.json');
  const path = await download.path();
  const text = await readFile(path, 'utf8');
  expect(text).not.toContain('sk-ant');
  expect(text).not.toContain('borrador privado');

  // Otro equipo, sin clave: abre con la demostración.
  const { baseURL, viewport, isMobile, hasTouch } = info.project.use;
  const other = await browser.newContext({ baseURL, viewport, isMobile, hasTouch });
  await other.addInitScript(() => localStorage.setItem('entabla:voz', '{"replies":false}'));
  const far = await other.newPage();
  await far.goto('/');
  await projects(far).click();
  await dialog(far).getByLabel('Abrir archivo').setInputFiles({ name: 'foto.json', mimeType: 'application/json', buffer: Buffer.from('hola') });
  await expect(dialog(far).getByRole('alert')).toHaveText('Ese archivo no es un proyecto de Entabla.');
  await dialog(far).getByLabel('Abrir archivo').setInputFiles({ name: 'tienda.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(dialog(far)).toBeHidden();
  await expect(table(far, 'marca')).toBeVisible();
  await expect(far.getByRole('log')).toContainText('suma la marca');
  await far.reload();
  await expect(table(far, 'marca')).toBeVisible();
  await projects(far).click();
  await expect(dialog(far).getByRole('button', { name: /^Volver a esta versión/ })).toHaveCount(1);
  await other.close();
});

test('cada turno deja una versión a la que se puede volver, y deshacerlo', async ({ context, page }, info) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await ask(page, 'suma la marca');
  await projects(page).click();
  await expect(dialog(page).getByText('Actual', { exact: true })).toBeVisible();
  await shot(page, info.project.name, 'versiones');
  await dialog(page).getByRole('button', { name: 'Volver a esta versión: una tienda con producto' }).click();
  await page.keyboard.press('Escape');
  await expect(table(page, 'marca')).toHaveCount(0);
  await expect(table(page, 'producto')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(table(page, 'marca')).toBeVisible();
});

test('eliminar pide confirmación y no toca los demás', async ({ context, page }) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await projects(page).click();
  await dialog(page).getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(dialog(page)).toBeHidden();
  await ask(page, 'un hotel con reserva');
  await projects(page).click();
  await dialog(page).getByRole('button', { name: 'Eliminar una tienda con producto' }).click();
  expect(await stored(page)).toHaveLength(2);
  await dialog(page).getByRole('button', { name: 'Eliminar para siempre' }).click();
  await expect.poll(async () => (await stored(page)).map((p) => p.title)).toEqual(['un hotel con reserva']);
  // Eliminar el abierto deja un lienzo en blanco, no la demostración.
  await dialog(page).getByRole('button', { name: 'Eliminar', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Eliminar para siempre' }).click();
  await expect.poll(() => stored(page)).toEqual([]);
  await expect(table(page, 'reserva')).toHaveCount(0);
});

test('dos pestañas con el mismo proyecto no se pisan', async ({ context, page }, info) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await expect.poll(async () => (await stored(page))[0]?.data ?? '').toContain('TABLE producto');
  const second = await context.newPage();
  await second.goto('/');
  await expect(table(second, 'producto')).toBeVisible();
  await ask(second, 'suma la marca');
  await expect.poll(async () => (await stored(second))[0]?.data).toContain('TABLE marca');
  await ask(page, 'suma un cupon');
  await expect(page.getByRole('alert')).toContainText('cambió en otra pestaña');
  await shot(page, info.project.name, 'copia');
  const data = (await stored(page)).map((p) => p.data);
  expect(data).toHaveLength(2);
  expect(data.filter((d) => d.includes('TABLE marca') && !d.includes('TABLE cupon'))).toHaveLength(1);
  expect(data.filter((d) => d.includes('TABLE cupon') && !d.includes('TABLE marca'))).toHaveLength(1);
});

test('cerrar con un guardado en camino conserva lo último y no duplica el proyecto', async ({ context, page }) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await expect.poll(async () => (await stored(page))[0]?.data ?? '').toContain('TABLE producto');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const put = IDBObjectStore.prototype.put;
        const box = document.querySelector('textarea') as HTMLTextAreaElement;
        IDBObjectStore.prototype.put = function (...args) {
          // Desde aquí la página «se cierra»: este guardado es el último que llega.
          IDBObjectStore.prototype.put = () => {
            throw new Error('página cerrada');
          };
          const request = put.apply(this, args);
          document.execCommand('insertText', false, ' dos');
          window.dispatchEvent(new Event('pagehide'));
          Storage.prototype.setItem = () => undefined;
          setTimeout(resolve, 100);
          return request;
        };
        box.focus();
        document.execCommand('insertText', false, 'uno');
      }),
  );
  await page.close();
  const again = await context.newPage();
  await again.goto('/');
  await expect(again.getByLabel('Tu mensaje')).toHaveValue('uno dos', { timeout: 15_000 });
  expect(await stored(again)).toHaveLength(1);
});

test('recupera el proyecto guardado por la versión anterior', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sembrado')) return;
    sessionStorage.setItem('sembrado', '1');
    const old = { version: 1, schema: 'TABLE antigua', pins: {}, turns: [], messages: [{ kind: 'user', text: 'mi diseño' }], draft: '' };
    localStorage.setItem('entabla:proyecto', JSON.stringify(old));
  });
  await page.goto('/');
  await expect(table(page, 'antigua')).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('entabla:proyecto'))).toBeNull();
  await page.reload();
  await expect(table(page, 'antigua')).toBeVisible();
  await expect(projects(page)).toHaveText('mi diseño');
});

test('sin IndexedDB se puede trabajar, avisa y deja descargar', async ({ context, page }) => {
  await connect(context);
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException('bloqueado', 'SecurityError');
    };
  });
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await expect(page.getByRole('alert')).toContainText('no permitió guardar');
  await projects(page).click();
  // Cambiar de proyecto perdería el actual.
  await dialog(page).getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('no permitió guardar');
  await expect(table(page, 'producto')).toBeAttached();
  await expect(dialog(page).getByRole('button', { name: 'Descargar proyecto' })).toBeEnabled();
});

for (const [name, delay] of [['tarda', 1500], ['no responde', null]] as const) {
  test(`si IndexedDB ${name} al abrir, lo dice y no se pierde nada`, async ({ context, page }) => {
    await connect(context);
    await page.goto('/');
    await ask(page, 'una tienda con producto');
    await expect.poll(async () => (await stored(page))[0]?.data ?? '').toContain('TABLE producto');

    const slow = await context.newPage();
    await slow.addInitScript((delay) => {
      const open = indexedDB.open.bind(indexedDB);
      const late = (...args: Parameters<typeof open>) => {
        const fake = {} as IDBOpenDBRequest;
        if (delay) {
          setTimeout(() => {
            const real = open(...args);
            real.onsuccess = (e) => {
              Object.defineProperty(fake, 'result', { value: real.result });
              fake.onsuccess?.call(fake, e);
            };
          }, delay);
        }
        return fake;
      };
      indexedDB.open = late;
    }, delay);
    await slow.goto('/');
    await expect(slow.getByText('Abriendo tu proyecto…')).toBeVisible();
    if (delay) await expect(table(slow, 'producto')).toBeVisible();
    else await expect(slow.getByRole('alert')).toContainText('No se pudo abrir el proyecto guardado', { timeout: 15_000 });
    expect((await stored(page))[0]?.data).toContain('TABLE producto');
  });
}

test('la clave no llega a IndexedDB, y cambiar de proyecto detiene el turno', async ({ context, page }) => {
  await connect(context);
  await page.goto('/');
  await ask(page, 'una tienda con producto');
  await page.getByLabel('Tu mensaje').fill(`mi clave es ${KEY}`);
  await projects(page).click();
  await dialog(page).getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(dialog(page)).toBeHidden();
  expect(JSON.stringify(await stored(page))).not.toContain('sk-ant');

  await context.unroute('https://api.anthropic.com/**');
  await context.route('https://api.anthropic.com/**', () => undefined);
  await page.getByLabel('Tu mensaje').fill('algo lento');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Pensando');
  await projects(page).click();
  await dialog(page).getByRole('button', { name: /^una tienda con producto/ }).click();
  await expect(table(page, 'producto')).toBeVisible();
  await expect(page.getByRole('status')).not.toHaveText('Pensando');
  await expect(page.getByLabel('Tu mensaje')).toHaveValue('');
  await expect(page.getByRole('log')).not.toContainText('algo lento');
});
