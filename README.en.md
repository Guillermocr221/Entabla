# Entabla

**Talk your database into shape.** [Español](README.md)

Entabla is a web app for designing databases by talking with Claude. You ask for a change, by voice or in writing, and the entity-relationship diagram is drawn while Claude answers. You can correct course at every turn instead of waiting for the whole schema.

![Claude draws the tables of a veterinary clinic during a conversation](docs/demo.en.gif)

**[Try the demo](https://guillermocr221.github.io/Entabla/)**: no account or key needed. Without a key, you will see a recorded conversation.

## What it does

- Draws tables, columns and relationships as they arrive, and lays out the diagram for you.
- Talks by voice with an open microphone: you can interrupt by speaking. Typing always works.
- Exports to PostgreSQL, MySQL and DBML, and warns you about anything a format does not support.
- Keeps several projects with their conversation and versions. You can download them and open them on another device.
- Comes in Spanish and English. It follows your browser's language, and you can change it in Settings.

## Using it with your key

Entabla is free, but Claude's replies are billed to your API account.

1. Create a key in the [Claude console](https://platform.claude.com/settings/keys). It is best to make one just for Entabla, in a workspace with a spend limit.
2. In Entabla, press **Use my key** and paste it.
3. Ask for something like “an online store with orders and payments” and go from there.

| Action | How |
|---|---|
| Turn the microphone on or off | Space bar |
| Silence the voice or turn off the microphone | Esc |
| Undo and redo | Ctrl+Z and Ctrl+Shift+Z (Cmd on Mac) |
| Change a name | Double-click, or Enter with the keyboard |
| Move through a table's columns | Up and down arrows |
| Move a table | Drag it, or Shift and an arrow |

Dictation depends on the browser: it works in Chrome, Edge and Safari. Brave does not allow it.

## Privacy

Entabla has no server of its own, no accounts and no analytics.

- **Your key** goes straight from the browser to the Claude API. It is erased when you close the tab, unless you choose to save it on that device. It is never included in the projects you download.
- **Your messages and schema** are sent to the Claude API to get each reply, under Anthropic's terms.
- **Your voice** is turned into text by the browser. Some browsers, such as Chrome, send the audio to their own service. Entabla only receives the text.
- **Your projects** are stored in your browser. If you clear the site's data they are lost, so download the ones you care about.
- The demo is hosted on GitHub Pages, so GitHub receives the usual data of a visit, such as the IP address.

A security policy prevents the page from connecting to anything other than the site itself and `api.anthropic.com`.

## Running it on your computer

You need [Node.js](https://nodejs.org/) 22.12 or later and [Git](https://git-scm.com/).

```bash
git clone https://github.com/Guillermocr221/Entabla.git
cd Entabla
npm install
npm run dev
```

Open the address shown in the terminal, usually `http://localhost:5173`.

To publish your own copy, `npm run build` leaves the site in `dist/`. They are static files: they work on any hosting, including inside a subfolder.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains how the app is built, how to run the tests and how to add an export format. It also lists open ideas. It is written in Spanish, like the code comments, but issues and pull requests in English are welcome.

## License

[MIT](LICENSE). The Inter and Inter Tight fonts use the [SIL Open Font License](https://openfontlicense.org/). The published site includes its dependencies' licenses in `licencias.md` and `licencias-letras.txt`.

Entabla is an independent project, not affiliated with Anthropic. Claude is a trademark of Anthropic.
