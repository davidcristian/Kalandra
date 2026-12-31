# Kalandra's browser extension

The extension for the stash page of [Kalandra's website](https://kalandra.ashoal.com) and for the overlay. What it does is in
[docs/browser-extension.md](../docs/browser-extension.md), and how it works in
[docs/dev/modules/extension.md](../docs/dev/modules/extension.md).

## Build the package for Firefox from this source

These steps give the files that are in the store. They were run on Debian 12 with Node 24 and its npm, which is all they need.

1. Unpack the source and open a terminal in its root folder, which has the folders `app` and `extension`.
2. Run:

   ```sh
   npm ci --prefix app/renderer
   npm run make-index-files --prefix app/renderer
   npm ci --prefix extension
   npm run build:firefox --prefix extension
   ```

The result is in `extension/dist-firefox/`.

- `background.js` and `page.js` are bundled by Vite and not minified. They are built from `extension/src/`, the pricing code in
  `app/renderer/src/` and `app/ipc/browser-link.ts`.
- `data/` has English names and stats of the game from `app/renderer/public/data/`. The `.bin` files are search indexes of the
  `.ndjson` files beside them, which `make-index-files` writes. None of it is code.
- `LICENSES-OF-PACKAGES.txt` names the npm packages whose code is in the built files, with their versions.

`npm run build --prefix extension` builds the one for Chrome into `extension/dist/`.
