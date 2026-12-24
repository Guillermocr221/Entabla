import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Solo el propio sitio y la API de Claude: ni analítica, ni scripts ajenos, ni letras remotas. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://api.anthropic.com",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** En desarrollo no se aplica, porque Vite inserta estilos y scripts en la página. */
const contentSecurityPolicy = (): Plugin => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' },
  ],
});

export default defineConfig(({ mode }) => {
  // `vite build --mode development` conserva los avisos de React y el botón de desarrollo: lo usan las pruebas.
  if (mode === 'development') process.env.NODE_ENV = 'development';
  return {
    // Rutas relativas: el sitio estático funciona en la raíz o en una subcarpeta.
    base: './',
    plugins: [react(), tailwindcss(), contentSecurityPolicy()],
    // Sin recursos incrustados como `data:`, que la política bloquearía.
    build: { assetsInlineLimit: 0 },
    test: {
      projects: [
        { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
        {
          extends: true,
          test: { name: 'sql', include: ['tests/sql/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
        },
      ],
    },
  };
});
