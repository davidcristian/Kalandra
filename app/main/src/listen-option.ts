import type { AddressInfo, Server } from "net";

export interface ListenAddress {
  host: string;
  port: number;
}

export interface ListenOption {
  address: ListenAddress;
  error?: string;
}

const MAX_PORT = 65535;

// A browser cannot open the address of every interface, so the page of such a server is at the loopback address
const LOOPBACK_ADDRESSES = new Set(["0.0.0.0", "::", "127.0.0.1"]);

// --listen=[host][:port], with an IPv6 host in brackets: --listen=[::1]:9001
export function readListenOption(
  argv: readonly string[],
  defaults: ListenAddress,
): ListenOption {
  const arg = argv.find((a) => a === "--listen" || a.startsWith("--listen="));
  if (arg === undefined) return { address: defaults };
  if (arg === "--listen") {
    return {
      address: defaults,
      error: "--listen needs its value after =, such as --listen=:9001",
    };
  }

  const value = arg.slice("--listen=".length);
  const match = /^(?:\[([^\]]+)\]|([^:[\]]*))(?::(\d*))?$/.exec(value);
  if (!match) {
    return {
      address: defaults,
      error: `--listen value "${value}" is unreadable`,
    };
  }
  const host = match[1] ?? match[2];
  const portText = match[3];
  const port = portText ? Number(portText) : defaults.port;
  if (port > MAX_PORT) {
    return { address: defaults, error: `--listen has a port over ${MAX_PORT}` };
  }
  return { address: { host: host || defaults.host, port } };
}

/**
 * Returns the loopback address of the page, which the overlay window opens. It is the number and not `localhost`: for
 * the name, a browser also tries `::1`, where another program can listen on the same port and send its own page.
 */
export function loopbackUrl(address: ListenAddress): string {
  const host = address.host.includes(":") ? "[::1]" : "127.0.0.1";
  return `http://${host}:${address.port}`;
}

/**
 * Returns the address a browser on this computer opens the page at, for the address the server listens on. In a dev run
 * it is the dev server, which has the page's files and passes the links of `RunKey` on to main.
 */
export function pageUrl(address: ListenAddress): string {
  if (process.env.VITE_DEV_SERVER_URL) return process.env.VITE_DEV_SERVER_URL;
  if (LOOPBACK_ADDRESSES.has(address.host)) return loopbackUrl(address);
  const host = address.host.includes(":") ? `[${address.host}]` : address.host;
  return `http://${host}:${address.port}`;
}

/** Listens on `address`, or on `fallback` after `address` fails, and resolves the address it listens on. */
export async function listenWithFallback(
  server: Server,
  address: ListenAddress,
  fallback: ListenAddress,
  onFallback: (error: Error) => void,
): Promise<ListenAddress> {
  try {
    return await listen(server, address);
  } catch (error) {
    const isFallback =
      address.host === fallback.host && address.port === fallback.port;
    if (isFallback || !(error instanceof Error)) throw error;
    onFallback(error);
    return await listen(server, fallback);
  }
}

async function listen(server: Server, address: ListenAddress) {
  return await new Promise<ListenAddress>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      const info = server.address() as AddressInfo;
      resolve({ host: info.address, port: info.port });
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen({ host: address.host, port: address.port });
  });
}
