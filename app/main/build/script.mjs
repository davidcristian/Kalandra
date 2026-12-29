import childProcess from "child_process";
import esbuild from "esbuild";
import { buildValues } from "./values.mjs";

const isDev = !process.argv.includes("--prod");

// Importing electron throws when its binary is missing, and only the dev runner starts Electron.
const electron = isDev ? (await import("electron")).default : null;

const electronRunner = (() => {
  let handle = null;
  return {
    restart() {
      console.info("Restarting Electron process.");

      if (handle) handle.kill();
      handle = childProcess.spawn(electron, ["."], {
        stdio: "inherit",
      });
    },
  };
})();

const mainContext = await esbuild.context({
  entryPoints: ["src/main.ts", "src/text-process.ts"],
  bundle: true,
  minify: !isDev,
  platform: "node",
  external: ["electron", "koffi", "uiohook-napi", "electron-overlay-window"],
  outdir: "dist",
  define: buildValues(isDev),
  plugins: isDev
    ? [
        {
          name: "electron-runner",
          setup(build) {
            build.onEnd((result) => {
              if (!result.errors.length) electronRunner.restart();
            });
          },
        },
      ]
    : [],
});

if (isDev) {
  await mainContext.watch();
} else {
  await mainContext.rebuild();
  mainContext.dispose();
}
