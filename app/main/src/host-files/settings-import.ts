import path from "path";
import { promises as fs } from "fs";
import type { ServerResponse } from "http";
import { app } from "electron";
import {
  IMPORT_ROUTE,
  type ImportedSettings,
  type ImportSource,
} from "../../../ipc/settings-import";
import type { HttpRoutes } from "../server";
import type { Logger } from "../RemoteLogger";
import { configFault } from "../payload-checks";

/** Returns the folder that Exiled Exchange 2 keeps its settings and images in. */
function sourceFolder(): string {
  return path.join(app.getPath("appData"), "exiled-exchange-2", "apt-data");
}

async function exists(file: string): Promise<boolean> {
  return await fs.access(file).then(
    () => true,
    () => false,
  );
}

function sendJson(res: ServerResponse, body: ImportSource | ImportedSettings) {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

/** Copies the images, whose names are hashes of their contents, and leaves those that Kalandra has. */
async function copyImages(): Promise<void> {
  const from = path.join(sourceFolder(), "files");
  if (!(await exists(from))) return;
  const to = path.join(app.getPath("userData"), "apt-data", "files");
  await fs.cp(from, to, { recursive: true, force: false });
}

async function importSettings(
  backUp: () => Promise<void>,
): Promise<ImportedSettings> {
  const file = path.join(sourceFolder(), "config.json");
  const contents = await fs.readFile(file, "utf8");
  const fault = configFault(contents);
  if (fault) throw new Error(`${file} is no config, because ${fault}`);
  await backUp();
  await copyImages();
  return { contents };
}

/** Adds the routes that find and read the settings of Exiled Exchange 2. They change none of its files. */
export function addSettingsImportRoutes(
  routes: HttpRoutes,
  logger: Pick<Logger, "write">,
  backUp: () => Promise<void>,
) {
  routes.addListener("request", (req, res) => {
    if (req.url !== IMPORT_ROUTE) return;
    if (req.method === "GET") {
      void exists(path.join(sourceFolder(), "config.json")).then((found) => {
        sendJson(res, { found });
      }); // exists() turns every failure into false
      return;
    }
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("allow", "GET, POST");
      res.end();
      return;
    }
    importSettings(backUp).then(
      (settings) => {
        sendJson(res, settings);
      },
      (error: Error) => {
        logger.write(
          `error [settings-import] Cannot import the settings of Exiled Exchange 2: ${error.message}`,
        );
        res.statusCode = 500;
        res.end();
      },
    );
  });
}
