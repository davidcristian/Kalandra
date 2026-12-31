import type { Duplex } from "node:stream";

/** Parses `DBUS_SESSION_BUS_ADDRESS` (or `XDG_RUNTIME_DIR/bus`) into a UNIX socket path. */
export function sessionBusSocketPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const raw = env.DBUS_SESSION_BUS_ADDRESS;
  if (raw) {
    for (const part of raw.split(";")) {
      if (!part.startsWith("unix:")) continue;
      for (const kv of part.slice("unix:".length).split(",")) {
        const eq = kv.indexOf("=");
        if (eq === -1) continue;
        const key = kv.slice(0, eq);
        const val = decodeURIComponent(kv.slice(eq + 1));
        if (key === "path") return val;
        if (key === "abstract") return `\0${val}`;
      }
    }
  }
  if (env.XDG_RUNTIME_DIR) return `${env.XDG_RUNTIME_DIR}/bus`;
  throw new Error("No D-Bus session socket address found");
}

/** Performs D-Bus EXTERNAL SASL authentication and returns any bytes already buffered after `OK`. */
export async function authenticateDbus(
  stream: Duplex,
  uid: number,
): Promise<Buffer> {
  const hex = Buffer.from(String(uid), "ascii").toString("hex");
  return await new Promise<Buffer>((resolve, reject) => {
    let acc: Buffer = Buffer.alloc(0);
    const cleanup = () => {
      stream.off("data", onData);
      stream.off("error", onError);
      stream.off("close", onClose);
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error("D-Bus closed during authentication"));
    };
    const onData = (chunk: Buffer) => {
      acc = Buffer.concat([acc, chunk]);
      const crlf = acc.indexOf("\r\n");
      if (crlf === -1) return;
      const line = acc.subarray(0, crlf).toString("ascii");
      const rest = acc.subarray(crlf + 2);
      cleanup();
      if (!line.startsWith("OK ")) {
        reject(new Error(`D-Bus authentication failed: ${line}`));
        return;
      }
      stream.write("BEGIN\r\n");
      resolve(rest);
    };
    stream.on("data", onData);
    stream.on("error", onError);
    stream.on("close", onClose);
    stream.write(`\0AUTH EXTERNAL ${hex}\r\n`);
  });
}
