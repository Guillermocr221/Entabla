import { defineConfig, devices } from '@playwright/test';

const SITE = 'node_modules/.e2e';
const PRODUCTION = /production\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5199',
    // La app sigue el idioma del navegador; la fase 5 prueba el inglés.
    locale: 'es-ES',
    trace: 'retain-on-failure',
    // Un micrófono simulado, con pitidos: las pruebas nunca abren el real.
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'] },
  },
  projects: [
    { name: 'escritorio', testIgnore: PRODUCTION, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'movil', testIgnore: PRODUCTION, use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'produccion', testMatch: PRODUCTION, use: { ...devices['Desktop Chrome'] } },
  ],
  // Se prueban compilaciones: llevan la política de seguridad y no chocan con un `npm run dev` abierto.
  // La raíz es la de desarrollo, con su botón; `/prod/` es la que se publica, servida desde una subcarpeta.
  webServer: {
    command: [
      `npx vite build --mode development --outDir ${SITE} --emptyOutDir`,
      `npx vite build --outDir ${SITE}/prod`,
      `npx vite preview --outDir ${SITE} --port 5199 --strictPort`,
    ].join(' && '),
    url: 'http://localhost:5199',
  },
});
