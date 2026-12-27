import fs from "node:fs/promises";
import path from "node:path";

const SCRIPT = path.join(import.meta.dirname, "linux-start.sh");

/**
 * Puts `linux-start.sh` in place of the packed Linux program, which it starts as `kalandra-bin`. Electron chooses
 * between X11 and Wayland before it runs the app, so only its command line can change that.
 */
export default async function addLinuxStart({
  electronPlatformName,
  appOutDir,
  packager,
}) {
  if (electronPlatformName !== "linux") return;

  const program = path.join(appOutDir, packager.executableName);
  await fs.rename(program, path.join(appOutDir, "kalandra-bin"));
  await fs.copyFile(SCRIPT, program);
  await fs.chmod(program, 0o755);
}
