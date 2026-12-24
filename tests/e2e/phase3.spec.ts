import { expect, type Page, test } from '@playwright/test';
import { sse } from '../sse';

const KEY = 'sk-ant-api03-falsa-para-pruebas';

interface Fake {
  phrases: string[];
  spoken: string[];
  /** Veces que micrófono y voz coincidieron. */
  overlaps: number;
  streams: MediaStream[];
  /** La persona dice algo por el micrófono abierto. */
  say(text: string): void;
}
const fake = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake);

/**
 * Dictado y voz simulados. Cada apertura del micrófono dicta la siguiente frase; con una vacía, espera a `say`.
 * Las frases largas de la app duran hasta que alguien la calla.
 * Si coinciden, el dictado «oye» lo que dice la app, como pasaría de verdad.
 */
async function fakeVoice(page: Page, phrases: string[], error = '') {
  await page.addInitScript(
    ({ phrases, error }) => {
      const state = { phrases, spoken: [] as string[], overlaps: 0, streams: [] as MediaStream[], say: (text: string) => mic?.emit(text) };
      let mic: FakeRecognition | null = null;
      let queue: { text: string; onend?: () => void }[] = [];

      class FakeRecognition {
        onstart?: () => void;
        onresult?: (e: unknown) => void;
        onerror?: (e: unknown) => void;
        onend?: () => void;
        private timers: number[] = [];
        emit(text: string) {
          this.onresult?.({ results: [[{ transcript: text }]] });
        }
        hear(text: string) {
          state.overlaps++;
          this.emit(text);
        }
        start() {
          activate(this);
          if (queue[0]) this.hear(queue[0].text);
          this.timers.push(
            window.setTimeout(() => {
              if (error) {
                this.onerror?.({ error });
                return this.close();
              }
              this.onstart?.();
            }, 40),
          );
          const phrase = error ? undefined : state.phrases.shift();
          if (!phrase) return;
          phrase.split(' ').forEach((_, i, words) =>
            this.timers.push(window.setTimeout(() => this.emit(words.slice(0, i + 1).join(' ')), 500 + i * 60)),
          );
        }
        stop() {
          window.setTimeout(() => this.close(), 30);
        }
        abort() {
          this.close();
        }
        private close() {
          this.timers.forEach(clearTimeout);
          if (mic === this) mic = null;
          this.onend?.();
        }
      }
      const activate = (r: FakeRecognition) => (mic = r);
      const next = () => {
        const u = queue[0];
        if (!u) return;
        state.spoken.push(u.text);
        mic?.hear(u.text);
        window.setTimeout(() => {
          if (queue[0] !== u) return;
          queue.shift();
          u.onend?.();
          next();
        }, u.text.length > 30 ? 25_000 : 700);
      };
      const synth = {
        get speaking() {
          return queue.length > 0;
        },
        getVoices: () => [{ lang: 'es-ES', localService: true, default: true }],
        speak(u: { text: string }) {
          queue.push(u);
          if (queue.length === 1) next();
        },
        cancel: () => (queue = []),
        addEventListener: () => undefined,
      };
      const define = (name: string, value: unknown) => Object.defineProperty(window, name, { value, configurable: true });
      define('fake', state);
      define('SpeechRecognition', FakeRecognition);
      define('speechSynthesis', synth);
      define('SpeechSynthesisUtterance', function (this: { text: string }, text: string) {
        this.text = text;
      });
      const media = navigator.mediaDevices;
      const open = media.getUserMedia.bind(media);
      media.getUserMedia = async (c) => {
        const stream = await open(c);
        state.streams.push(stream);
        return stream;
      };
    },
    { phrases, error },
  );
}

/** Habla y devuelve lo que muestra la caja en el siguiente fotograma, sin depender de lo que tarde la prueba. */
const say = (page: Page, text: string, typed = '') =>
  page.evaluate(
    async ([text, typed]) => {
      const box = document.querySelector('textarea') as HTMLTextAreaElement;
      (window as unknown as { fake: Fake }).fake.say(text);
      await new Promise(requestAnimationFrame);
      if (typed) {
        box.focus();
        document.execCommand('insertText', false, typed);
      }
      return box.value;
    },
    [text, typed] as const,
  );

async function open(page: Page, answers: string[] = []) {
  const pedidos: string[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    pedidos.push(route.request().postDataJSON().messages.at(-1).content.split('Pedido del usuario:\n')[1]);
    await route.fulfill({
      contentType: 'text/event-stream',
      headers: { 'access-control-allow-origin': '*' },
      body: sse(answers.shift() ?? 'SAY Listo.'),
    });
  });
  await page.addInitScript((key) => sessionStorage.setItem('entabla:clave', key), KEY);
  await page.goto('/');
  return pedidos;
}

const mic = (page: Page) => page.getByRole('button', { name: 'Hablar', exact: true });
const status = (page: Page) => page.getByRole('status');
const accept = (page: Page) => page.getByRole('button', { name: 'Usar el micrófono' }).click();

test('cinco turnos seguidos con un solo toque, sin transcribirse a sí misma', async ({ page }, info) => {
  const phrases = ['una tienda online', 'agrega marcas', 'agrega cupones', 'agrega reseñas', 'agrega envíos'];
  await fakeVoice(page, ['', ...phrases.slice(1)]);
  const names = ['producto', 'marca', 'cupon', 'resena', 'envio'];
  const pedidos = await open(page, names.map((n) => `SAY Agrego ${n}.\nTABLE ${n}\nCOL ${n}.id bigint PK\nASK ¿Qué más quieres?`));
  await page.getByLabel('Manos libres').check();
  await mic(page).click();
  const dialog = page.getByRole('dialog', { name: 'Antes de usar el micrófono' });
  await expect(dialog).toContainText('envían el audio a su propio servicio');
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-aviso-microfono.png` });
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  expect(await say(page, 'una tienda')).toBe('una tienda');
  expect(await say(page, 'una tienda online')).toBe('una tienda online');
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-escuchando.png` });

  await expect(page.locator('[data-table="envio"]')).toBeVisible({ timeout: 40_000 });
  expect(pedidos).toEqual(phrases);
  await expect.poll(async () => (await fake(page)).spoken.length, { timeout: 8000 }).toBe(10);
  const { spoken, overlaps } = await fake(page);
  expect(spoken.slice(0, 3)).toEqual(['Agrego producto.', '¿Qué más quieres?', 'Agrego marca.']);
  expect(overlaps).toBe(0);
});

test('hablar corta la voz; Esc la calla; el micrófono se suelta al terminar', async ({ page }, info) => {
  await fakeVoice(page, ['', 'otra cosa']);
  const pedidos = await open(page, ['SAY Una frase que nadie dejaría terminar, de lo larga que es.\nTABLE a\nASK ¿Y ahora?', 'SAY Otra frase, bastante más larga que la anterior.\nTABLE b']);
  await page.keyboard.press('Space');
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  // El volumen real solo se mide en Chrome de escritorio.
  const streams = () => page.evaluate(() => (window as unknown as { fake: Fake }).fake.streams.map((s) => s.getTracks()[0]?.readyState));
  if (info.project.name === 'escritorio') await expect.poll(streams).toEqual(['live']);
  await say(page, 'una tienda');
  await expect(status(page)).toHaveText('Hablando', { timeout: 15_000 });
  if (info.project.name === 'escritorio') expect(await streams()).toEqual(['ended']);
  else expect(await streams()).toEqual([]);
  // Con manos libres apagado no vuelve a escuchar solo: aquí se interrumpe a la app.
  await mic(page).click();
  await expect(status(page)).toHaveText('Escuchando');
  await expect.poll(() => pedidos).toEqual(['una tienda', 'otra cosa']);
  await expect(status(page)).toHaveText('Hablando', { timeout: 15_000 });
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-hablando.png` });
  await page.keyboard.press('Escape');
  await expect(status(page)).toHaveText('Listo');
  expect((await fake(page)).overlaps).toBe(0);
});

test('Responder con voz se puede apagar y se recuerda', async ({ page }) => {
  await fakeVoice(page, []);
  await open(page, ['SAY Hola.', 'SAY Hola otra vez.']);
  await page.getByLabel('Responder con voz').uncheck();
  await page.reload();
  await expect(page.getByLabel('Responder con voz')).not.toBeChecked();
  await page.getByLabel('Tu mensaje').fill('hola');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Hola.', { exact: true })).toBeVisible();
  await expect(status(page)).toHaveText('Listo');
  expect((await fake(page)).spoken).toEqual([]);
});

test('sin permiso explica qué hacer; escribir cancela el dictado', async ({ page }) => {
  await fakeVoice(page, [], 'not-allowed');
  await open(page);
  await mic(page).click();
  await page.getByRole('button', { name: 'Seguir por escrito' }).click();
  await expect(status(page)).toHaveText('Listo');
  await mic(page).click();
  await accept(page);
  await expect(page.getByRole('alert')).toContainText('El micrófono no tiene permiso');
});

test('escribir durante el dictado lo cancela sin pisar el texto', async ({ page }) => {
  await fakeVoice(page, ['']);
  const pedidos = await open(page);
  await mic(page).click();
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  expect(await say(page, 'una tienda', 's')).toBe('una tiendas');
  await expect(status(page)).toHaveText('Listo');
  await say(page, 'una tienda grande');
  await page.waitForTimeout(2200);
  await expect(page.getByLabel('Tu mensaje')).toHaveValue('una tiendas');
  expect(pedidos).toEqual([]);
});

test('sin dictado oculta el micrófono, explica por qué y se puede escribir', async ({ page }, info) => {
  await fakeVoice(page, []);
  await page.addInitScript(() => {
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, name, { value: undefined });
  });
  const pedidos = await open(page);
  await expect(mic(page)).toHaveCount(0);
  await expect(page.getByText('Este navegador no permite dictar')).toBeVisible();
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-sin-dictado.png` });
  await page.getByLabel('Tu mensaje').fill('hola');
  await page.keyboard.press('Enter');
  await expect.poll(() => pedidos).toEqual(['hola']);
});

test('en Brave oculta el micrófono y recomienda otro navegador', async ({ page }) => {
  await fakeVoice(page, []);
  await page.addInitScript(() => Object.defineProperty(navigator, 'brave', { value: {} }));
  await open(page);
  await expect(mic(page)).toHaveCount(0);
  await expect(page.getByText('Brave no permite dictar')).toBeVisible();
});
