import path from "path";
import crypto from "crypto";
import { promises as fs } from "fs";
import { app } from "electron";
import { MAX_UPLOAD_BYTES } from "../../../ipc/uploads";
import type { HttpRoutes } from "../server";
import type { Logger } from "../RemoteLogger";
import { sendFile } from "../served-file";

// The image strip picks files with accept="image/*"; these are the image types Chromium shows in an <img>
const IMAGE_TYPES = new Map([
  [".apng", "image/apng"],
  [".avif", "image/avif"],
  [".bmp", "image/bmp"],
  [".gif", "image/gif"],
  [".ico", "image/x-icon"],
  [".jfif", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

export function addFileUploadRoutes(routes: HttpRoutes, logger: Logger) {
  const uploadsPath = path.join(app.getPath("userData"), "apt-data", "files");

  routes.addListener("request", (req, res) => {
    if (req.method !== "GET" || !req.url?.startsWith("/uploads/")) return;

    // Only the name is checked at an upload. Without a type, a browser that opens the address of a stored file runs
    // it as a page of the app when its bytes are HTML
    const extension = imageExtension(req.url) ?? "";
    res.setHeader(
      "content-type",
      IMAGE_TYPES.get(extension) ?? "application/octet-stream",
    );
    res.setHeader("x-content-type-options", "nosniff");
    sendFile(res, uploadsPath, req.url.slice("/uploads/".length));
  });

  routes.addListener("request", (req, res) => {
    if (req.method !== "POST" || !req.url?.startsWith("/uploads/")) return;

    const extension = imageExtension(req.url);
    if (!extension) {
      logger.write(`warn [uploads] Not an image file: ${req.url}`);
      res.statusCode = 415;
      res.end();
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        return req.destroy();
      }
      chunks.push(chunk);
    });
    req.once("end", () => {
      const contents = Buffer.concat(chunks);
      const hash = crypto.createHash("md5").update(contents).digest("hex");
      const filename = `${hash}${extension}`;

      writeUpload(uploadsPath, filename, contents).then(
        () => {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ name: filename }));
        },
        (error: Error) => {
          logger.write(`error [uploads] ${error.message}`);
          res.statusCode = 500;
          res.end();
        },
      );
    });
  });

  routes.addListener("request", (req, res) => {
    if (!req.url?.startsWith("/uploads/")) return;
    if (req.method === "GET" || req.method === "POST") return;

    res.statusCode = 405;
    res.setHeader("allow", "GET, POST");
    res.end();
  });
}

function imageExtension(url: string): string | undefined {
  const { pathname } = new URL(url, "http://localhost");
  const extension = path.posix.extname(pathname).toLowerCase();
  return IMAGE_TYPES.has(extension) ? extension : undefined;
}

async function writeUpload(folder: string, filename: string, contents: Buffer) {
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, filename), contents);
}
