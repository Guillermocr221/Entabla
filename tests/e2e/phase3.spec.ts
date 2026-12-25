import { expect, type Page, test } from '@playwright/test';
import { sse } from '../sse';

const KEY = 'sk-ant-api03-falsa-para-pruebas';

interface Fake {
  spoken: string[];
  /** Lo que el micrófono oyó de la propia app. */
  echoes: string[];
  /** Veces que se abrió el dictado. */
  sessions: number;
  streams: MediaStream[];
  /** La persona dice algo por el micrófono; `false` si está cerrado. */
  say(text: string): boolean;
}
const fake = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake);

/**
 * Dictado y voz simulados. El dictado oye a la persona (`say`) y también, algo deformada, la voz de la app.
 * Se corta solo cada pocos segundos, como los de verdad. Las frases largas de la app duran hasta que alguien la calla.
 */
async function fakeVoice(page: Page, error = '') {
  await page.addInitScript(
    ({ error }) => {
      const state = {
        spoken: [] as string[],
        echoes: [] as string[],
        sessions: 0,
        streams: [] as MediaStream[],
        say: (text: string) => mic?.emit(text) ?? false,
      };
      let mic: FakeRecognition | null = null;
      let queue: { text: string; onend?: () => void }[] = [];

      class FakeRecognition {
        onstart?: () => void;
        onresult?: (e: unknown) => void;
        onerror?: (e: unknown) => void;
        onend?: () => void;
        private timers: number[] = [];
        private parts: string[] = [];
        /** Alarga la última frase o empieza otra. */
        emit(text: string) {
          if (this.parts.length && text.startsWith(this.parts.at(-1) as string)) this.parts.pop();
          this.parts.push(text);
          this.onresult?.({ results: this.parts.map((transcript) => [{ transcript }]) });
          return true;
        }
        hear(text: string) {
          // Palabra por palabra, y con una de cada tres mal entendida.
          const words = text.split(' ').map((w, i) => (i % 3 === 1 ? w.slice(0, -1) : w));
          state.echoes.push(words.join(' '));
          words.forEach((_, i) => this.timers.push(window.setTimeout(() => this.emit(words.slice(0, i + 1).join(' ')), 150 + i * 80)));
        }
        start() {
          activate(this);
          state.sessions++;
          if (queue[0]) this.hear(queue[0].text);
          this.timers.push(window.setTimeout(() => this.close(), 6000));
          this.timers.push(
            window.setTimeout(() => {
              if (error) {
                this.onerror?.({ error });
                return this.close();
              }
              this.onstart?.();
            }, 40),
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
    { error },
  );
}

/** Habla en cuanto el micrófono oye, y devuelve lo que muestra la caja, sin depender de lo que tarde la prueba. */
const say = (page: Page, text: string, typed = '') =>
  page.evaluate(
    async ([text, typed]) => {
      const box = document.querySelector('textarea') as HTMLTextAreaElement;
      while (!(window as unknown as { fake: Fake }).fake.say(text)) await new Promise(requestAnimationFrame);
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
  await expect(page.getByLabel('Tu mensaje')).toBeVisible();
  return pedidos;
}

const mic = (page: Page) => page.getByRole('button', { name: 'Hablar', exact: true });
const status = (page: Page) => page.getByRole('status');
const accept = (page: Page) => page.getByRole('button', { name: 'Usar el micrófono' }).click();

const closeMic = (page: Page) => page.getByRole('button', { name: 'Cerrar el micrófono' });

test('cinco turnos seguidos con un solo toque, sin transcribirse a sí misma', async ({ page }, info) => {
  const phrases = ['una tienda online', 'agrega marcas y logos', 'ahora los cupones', 'también reseñas', 'faltan los envíos'];
  await fakeVoice(page);
  const names = ['producto', 'marca', 'cupon', 'resena', 'envio'];
  const pedidos = await open(page, names.map((n) => `SAY Agrego la tabla ${n}.\nTABLE ${n}\nCOL ${n}.id bigint PK\nASK ¿Qué más quieres?`));
  await mic(page).click();
  const dialog = page.getByRole('dialog', { name: 'Antes de usar el micrófono' });
  await expect(dialog).toContainText('envían el audio a su propio servicio');
  await expect(dialog).toContainText('queda abierto');
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-aviso-microfono.png` });
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  expect(await say(page, 'una tienda')).toBe('una tienda');
  expect(await say(page, 'una tienda online')).toBe('una tienda online');
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-escuchando.png` });
  for (const [i, phrase] of phrases.entries()) {
    if (i > 0) await say(page, phrase);
    await expect(page.locator(`[data-table="${names[i]}"]`)).toBeVisible({ timeout: 10_000 });
    // A veces la persona espera a que la app termine y a veces la interrumpe.
    if (i % 2) await expect.poll(async () => (await fake(page)).spoken.at(-1)).toBe('¿Qué más quieres?');
  }
  // Tiempo de sobra para que un eco mal filtrado se enviara solo.
  await page.waitForTimeout(4000);
  expect(pedidos).toEqual(phrases);
  await expect(page.getByLabel('Tu mensaje')).toHaveValue('');
  await expect(closeMic(page)).toBeVisible();
  const { echoes, sessions } = await fake(page);
  expect(echoes.length).toBeGreaterThan(4);
  expect(sessions).toBeGreaterThan(1);
});

test('hablar interrumpe a la app; Esc la calla; el micrófono sigue abierto hasta cerrarlo', async ({ page }, info) => {
  await fakeVoice(page);
  const pedidos = await open(page, ['SAY Una frase que nadie dejaría terminar, de lo larga que es.\nTABLE a', 'SAY Otra frase, bastante más larga que la anterior.\nTABLE b']);
  await page.keyboard.press('Space');
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  // El volumen real solo se mide en Chrome de escritorio.
  const streams = () => page.evaluate(() => (window as unknown as { fake: Fake }).fake.streams.map((s) => s.getTracks()[0]?.readyState));
  const measured = info.project.name === 'escritorio';
  await expect.poll(streams).toEqual(measured ? ['live'] : []);
  await say(page, 'una tienda');
  await expect(status(page)).toHaveText('Hablando', { timeout: 15_000 });
  await page.screenshot({ path: `test-results/capturas/${info.project.name}-hablando.png` });
  expect(await say(page, 'espera quiero otra cosa')).toBe('espera quiero otra cosa');
  await expect(status(page)).toHaveText('Escuchando');
  await expect.poll(() => pedidos).toEqual(['una tienda', 'espera quiero otra cosa']);
  await expect(status(page)).toHaveText('Hablando', { timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(status(page)).toHaveText('Escuchando');
  expect(await streams()).toEqual(measured ? ['live'] : []);
  await closeMic(page).click();
  await expect(status(page)).toHaveText('Listo');
  expect(await streams()).toEqual(measured ? ['ended'] : []);
  expect(pedidos).toHaveLength(2);
});

test('Responder con voz se puede apagar y se recuerda', async ({ page }) => {
  await fakeVoice(page);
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

test('sin permiso explica qué hacer', async ({ page }) => {
  await fakeVoice(page, 'not-allowed');
  await open(page);
  await mic(page).click();
  await page.getByRole('button', { name: 'Seguir por escrito' }).click();
  await expect(status(page)).toHaveText('Listo');
  await mic(page).click();
  await accept(page);
  await expect(page.getByRole('alert')).toContainText('El micrófono no tiene permiso');
});

test('corregir a mano lo dictado evita que se envíe solo, con el micrófono abierto', async ({ page }) => {
  await fakeVoice(page);
  const pedidos = await open(page);
  await mic(page).click();
  await accept(page);
  await expect(status(page)).toHaveText('Escuchando');
  expect(await say(page, 'una tienda', 's')).toBe('una tiendas');
  await page.waitForTimeout(2200);
  await expect(page.getByLabel('Tu mensaje')).toHaveValue('una tiendas');
  await expect(closeMic(page)).toBeVisible();
  expect(pedidos).toEqual([]);
});

test('sin dictado oculta el micrófono, explica por qué y se puede escribir', async ({ page }, info) => {
  await fakeVoice(page);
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
  await fakeVoice(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'brave', { value: {} }));
  await open(page);
  await expect(mic(page)).toHaveCount(0);
  await expect(page.getByText('Brave no permite dictar')).toBeVisible();
});
