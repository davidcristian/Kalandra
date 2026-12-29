import { join } from "node:path";
import { runInNewContext } from "node:vm";
import esbuild from "esbuild";
import { expect, it } from "vitest";
import { buildValues } from "../build/values.mjs";

/** Returns the website's address in a build of the app that runs with `env`. */
async function builtAddress(isDev, env) {
  const { outputFiles } = await esbuild.build({
    entryPoints: [join(import.meta.dirname, "../src/account/website.ts")],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    external: ["electron"],
    define: buildValues(isDev),
  });
  const module = { exports: {} };
  const parts = { module, process: { env }, require: () => ({}) };
  runInNewContext(outputFiles[0].text, parts);
  return module.exports.websiteUrl();
}

it.each([
  ["a released app", false, {}, "https://kalandra.ashoal.com"],
  [
    "a released app with KALANDRA_SITE",
    false,
    { KALANDRA_SITE: "http://x" },
    "https://kalandra.ashoal.com",
  ],
  ["a dev run", true, {}, "https://dev-kalandra.ashoal.com"],
  [
    "a dev run with KALANDRA_SITE",
    true,
    { KALANDRA_SITE: "http://x" },
    "http://x",
  ],
])("%s uses its own website", async (_name, isDev, env, expected) => {
  expect(await builtAddress(isDev, env)).toBe(expected);
});
