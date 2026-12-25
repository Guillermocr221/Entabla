import { useLanguage } from '../src/i18n';

/** Las pruebas no dependen del idioma del equipo que las corre. */
useLanguage.setState({ lang: 'es' });
