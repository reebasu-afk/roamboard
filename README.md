[![Room for every idea. Roamboard is an endless whiteboard for Windows.](docs/img/readme/banner.jpg)](https://reebasu-afk.github.io/roamboard/)

# Roamboard

Roamboard is an endless whiteboard for Windows. Sketches, sticky notes, pictures, tables and files all fit on one board, and it grows in every direction as you add more.

**[Download Roamboard](../../releases/latest)** (get `Roamboard-Setup.exe`) or see the **[website](https://reebasu-afk.github.io/roamboard/)**

It's free and needs Windows 10 or 11, 64-bit. It installs for your Windows account only, so you don't need an administrator password. To remove it, go to **Settings > Apps > Installed apps**. Your boards stay on your PC when you do.

> **Windows may show "Windows protected your PC".** Roamboard isn't code-signed, so Windows doesn't recognize the publisher. If you're happy to run it, choose **More info > Run anyway**. PCs with Smart App Control turned on may block it. You can also read the code here and [build it yourself](#build-it-yourself).

## Everything on one board

<img src="docs/img/readme/board.webp" width="720" alt="A treehouse plan in Roamboard with a drawing, a picture, a parts table and sticky notes">

Sketch the idea, add pictures, keep the parts list next to it and connect it all with lines. Zoom out for the whole project, or zoom in on one detail.

## Every tool, one key

<img src="docs/img/readme/wheel.webp" width="480" alt="The round tool wheel open over a drawing">

Hold **Alt** and the tool wheel opens around your pointer. Point at a pen, a colour or a size, then let go.

## Draw it rough, hold still

<img src="docs/img/readme/shapes.webp" width="480" alt="A wobbly circle, star and square above their clean versions">

Keep the pen down for a moment at the end of a stroke and it turns into a clean shape.

## Make it yours

<img src="docs/img/readme/themes.webp" width="720" alt="The same board in the whiteboard, kraft paper, wooden board and night blue themes">

Themes change the board, the windows and the menus together. Right-click a board to give it a background of its own.

## Updates

Once a day, Roamboard checks this page for a newer version. If there is one, a card appears in the sidebar. Click **Update**, then **Restart now**. Nothing is downloaded or installed before you click, and your boards stay as they are. To stop the daily check, go to **Settings > Help**.

Coming from 0.12.0, download the new version here once and run it over the old one.

## Privacy

- Your boards are stored only on your PC. There is no account and no usage data.
- Roamboard goes online to check GitHub for a newer version, and to fetch web links and web pictures you put on a board. It sends nothing about you or your boards, but those sites can see your IP address, as with any website visit.

## If it doesn't work

Open a [new issue](../../issues/new) with your Windows version, your Roamboard version and what you were doing.

## Build it yourself

You need [Node.js](https://nodejs.org) 22 or newer. In the project folder, run:

```
npm ci
npm start
```

This opens Roamboard from the code. To run the tests, use `npx playwright install chromium` once and then `npm test`. They drive the real app and need a display (`xvfb-run` on Linux).

To make the installer, you also need the [.NET SDK](https://dotnet.microsoft.com/download) 8 or newer and NSIS, which `npx electron-builder --win nsis` downloads once. Then run `npm run dist`. The result is in `dist`.

| Folder | What's in it |
|---|---|
| `src/main` | The window, files on disk, printing and updates |
| `src/ui` | The boards, tools, menus and themes |
| `setup` | The setup window |
| `scripts` | Building the app, the installer, the shapes and the marker font |
| `assets` | The icon and the marker font |
| `test` | The tests |
| `docs` | The website |

## Credits

Roamboard is made by [reebasu-afk](https://github.com/reebasu-afk).

It uses [Electron](https://www.electronjs.org), icons and shapes from [Phosphor Icons](https://phosphoricons.com), and [Paper.js](http://paperjs.org), [PDF.js](https://mozilla.github.io/pdf.js/), [perfect-freehand](https://github.com/steveruizok/perfect-freehand), [three.js](https://threejs.org) and [fflate](https://github.com/101arrowz/fflate). The marker font is made from Kalam and Caveat.

## License

[MIT](LICENSE). The marker font is under the [SIL Open Font License](assets/marker/OFL.txt).
