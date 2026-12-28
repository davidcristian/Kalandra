/** Where the extension finds the app's code, and which of its files it replaces with its own. */

import path from "node:path";

const RENDERER = path.resolve(import.meta.dirname, "../app/renderer");
const own = (file: string) =>
  path.resolve(import.meta.dirname, "src/app", file);

// The app's code also imports some of these with a relative path, so the end of the path counts
const REPLACED = [
  [/^(?:@\/web|\.\.?|\.\.\/\.\.)\/Config$/, own("config.ts")],
  [/^(?:@\/web\/background|\.)\/IPC$/, own("host.ts")],
  [/^(?:@\/web\/background|\.)\/Leagues$/, own("leagues.ts")],
  [/^(?:@\/assets|\.\.)\/client-string-loader$/, own("client-strings.ts")],
] as const;

export const alias = [
  ...REPLACED.map(([find, replacement]) => ({ find, replacement })),
  { find: "@ipc", replacement: path.resolve(RENDERER, "../ipc") },
  { find: "@specs", replacement: path.resolve(RENDERER, "specs") },
  { find: "@", replacement: path.resolve(RENDERER, "src") },
  // A second copy of Vue would not see the changes that the app's code makes
  {
    find: /^vue$/,
    replacement: path.resolve(
      RENDERER,
      "node_modules/vue/dist/vue.runtime.esm-bundler.js",
    ),
  },
  {
    find: /^(@vueuse\/core|neverthrow)$/,
    replacement: path.resolve(RENDERER, "node_modules/$1"),
  },
];
