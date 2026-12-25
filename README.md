# Entabla

**Conversa tu base de datos.** [English](README.en.md)

Entabla es una app web para diseñar bases de datos hablando con Claude. Pides un cambio, por voz o por escrito, y el diagrama entidad-relación se dibuja mientras Claude responde. Así corriges el rumbo en cada turno, sin esperar a que termine todo el esquema.

![Claude dibuja las tablas de una clínica veterinaria mientras conversa](docs/demo.gif)

**[Probar la demostración](https://guillermocr221.github.io/Entabla/)**: no pide cuenta ni clave. Sin clave, verás una conversación grabada.

## Qué hace

- Dibuja tablas, columnas y relaciones a medida que llegan, y ordena el diagrama solo.
- Conversa por voz con el micrófono abierto: puedes interrumpir hablando. Escribir funciona siempre.
- Exporta a PostgreSQL, MySQL y DBML, y avisa de lo que cada formato no admite.
- Guarda varios proyectos con su conversación y sus versiones. Puedes descargarlos y abrirlos en otro equipo.
- Está en español y en inglés. Sigue el idioma del navegador y se cambia en Ajustes.

## Usarla con tu clave

Entabla es gratis, pero las respuestas de Claude se cobran en tu cuenta de la API.

1. Crea una clave en la [consola de Claude](https://platform.claude.com/settings/keys). Te conviene que sea exclusiva para Entabla, en un espacio de trabajo con límite de gasto.
2. En Entabla, pulsa **Usar mi clave** y pégala.
3. Pide algo como «una tienda online con pedidos y pagos» y sigue desde ahí.

| Acción | Cómo |
|---|---|
| Abrir o cerrar el micrófono | Barra espaciadora |
| Callar la voz o cerrar el micrófono | Esc |
| Deshacer y rehacer | Ctrl+Z y Ctrl+Mayús+Z (Cmd en Mac) |
| Cambiar un nombre | Doble clic, o Intro con el teclado |
| Recorrer las columnas de una tabla | Flechas arriba y abajo |
| Mover una tabla | Arrastrarla, o Mayús y una flecha |

El dictado depende del navegador: funciona en Chrome, Edge y Safari. Brave no lo permite.

## Privacidad

Entabla no tiene servidor propio, cuentas ni analítica.

- **Tu clave** va directo del navegador a la API de Claude. Se borra al cerrar la pestaña, salvo que elijas guardarla en ese equipo. Nunca se incluye en los proyectos que descargas.
- **Tus mensajes y tu esquema** se envían a la API de Claude para obtener cada respuesta, y se rigen por las condiciones de Anthropic.
- **Tu voz** la convierte en texto el navegador. Algunos, como Chrome, envían el audio a su propio servicio. Entabla solo recibe el texto.
- **Tus proyectos** se guardan en tu navegador. Si borras los datos del sitio, se pierden: descarga los que te importen.
- La demostración se aloja en GitHub Pages, así que GitHub recibe los datos habituales de una visita, como la dirección IP.

Una política de seguridad impide que la página se conecte a algo que no sea el propio sitio y `api.anthropic.com`.

## Correrla en tu equipo

Necesitas [Node.js](https://nodejs.org/) 22.12 o posterior y [Git](https://git-scm.com/).

```bash
git clone https://github.com/Guillermocr221/Entabla.git
cd Entabla
npm install
npm run dev
```

Abre la dirección que aparece en la terminal, normalmente `http://localhost:5173`.

Para publicar tu propia copia, `npm run build` deja el sitio en `dist/`. Son archivos estáticos: sirven en cualquier alojamiento, también dentro de una subcarpeta.

## Contribuir

[CONTRIBUTING.md](CONTRIBUTING.md) explica cómo está hecha la app, cómo correr las pruebas y cómo agregar un formato de exportación. También hay una lista de ideas abiertas.

## Licencia

[MIT](LICENSE). Las letras Inter e Inter Tight usan la [SIL Open Font License](https://openfontlicense.org/). El sitio publicado incluye las licencias de sus dependencias en `licencias.md` y `licencias-letras.txt`.

Entabla es un proyecto independiente, sin relación con Anthropic. Claude es una marca de Anthropic.
