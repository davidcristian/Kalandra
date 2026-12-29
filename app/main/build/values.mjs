/** Returns what esbuild writes into the bundle in place of each of these exact texts. */
export function buildValues(isDev) {
  return {
    "process.env.STATIC": isDev ? '"../build/icons"' : '"."',
    "process.env.VITE_DEV_SERVER_URL": isDev
      ? '"http://localhost:5173"'
      : "null",
  };
}
