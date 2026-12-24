import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // Los nombres que llegan de Claude o de un archivo se muestran como texto, nunca como HTML.
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Muestra el contenido como texto.' },
        { selector: "MemberExpression[property.name='innerHTML']", message: 'Muestra el contenido como texto.' },
      ],
    },
  },
  {
    // El motor es TypeScript puro.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['react', 'react-dom', 'react/*', '@xyflow/*', 'zustand', 'zustand/*', '../store/*', '../components/*', '../i18n/*'], message: 'El motor no depende de la interfaz.' }] },
      ],
    },
  },
);
