import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { t } from './i18n';
import './index.css';
import { startApp } from './store/start';

const root = document.getElementById('root');
if (root) {
  const view = createRoot(root);
  // El proyecto se lee antes de mostrar la app, para que no parpadee un lienzo vacío. Solo si tarda se avisa.
  const timer = setTimeout(
    () =>
      view.render(
        <p role="status" className="grid h-full place-items-center text-accent">
          {t.opening}
        </p>,
      ),
    300,
  );
  void startApp().finally(() => {
    clearTimeout(timer);
    view.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
