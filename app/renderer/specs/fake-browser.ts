import { codeIn, KEY_HEADER, KEY_PROTOCOL, linkPath } from "@ipc/page-link";

/** The paths of a tab's requests that main answers without the key. */
const isPageFile = (path: string) => path.startsWith("/data/");

/** Stands in for a run of main: it answers a request only with its key, but for a file and a code. */
export class FakeMain {
  readonly codes = new Set<string>();
  /** The requests that came without the key, which main answers with 403. */
  readonly refused: string[] = [];
  /** Each request with the key, with its method. */
  readonly answered: string[] = [];

  constructor(readonly key: string) {}

  answer = async (path: string, init?: RequestInit): Promise<Response> => {
    const request = `${init?.method ?? "GET"} ${path}`;
    const code = codeIn(path.split("?")[1] ?? "");
    if (code !== null && request === `POST ${linkPath(code)}`) {
      return this.codes.delete(code)
        ? new Response(this.key)
        : new Response(null, { status: 403 });
    }
    if (isPageFile(path)) return new Response("file");
    if (new Headers(init?.headers).get(KEY_HEADER) !== this.key) {
      this.refused.push(request);
      return new Response(null, { status: 403 });
    }
    this.answered.push(request);
    return new Response(JSON.stringify({ name: path, contents: null }));
  };

  /** Notes a WebSocket as a request, and returns whether main opens it. */
  accepts(url: string, protocols: string | string[]): boolean {
    const [name, key] = [protocols].flat();
    const isOpen = name === KEY_PROTOCOL && key === this.key;
    (isOpen ? this.answered : this.refused).push(`WebSocket ${url}`);
    return isOpen;
  }
}

type StorageListener = (event: { key: string; newValue: string }) => void;

/** Stands in for a browser at the address of `main`, which a test can replace as a new run of Kalandra does. */
export class FakeBrowser {
  /** What each tab does when another one stores something. */
  private readonly listeners = new Map<object, StorageListener>();

  /** What the browser stores for the address, or null when it stores nothing and throws. */
  storage: Map<string, string> | null = new Map();

  constructor(public main: FakeMain) {}

  /** Returns the window of a new tab, or of one that loads again, with the entries of its history. */
  openTab(address: string) {
    const load = (to: string, base: URL | string | undefined) =>
      Object.assign(new URL(to, base), {
        reload: () => {
          tab.reloads += 1;
        },
      });
    const history = [load(address, "http://127.0.0.1:4321")];
    const storageNow = () => this.storage;
    const { listeners } = this;
    const tab = {
      /** How often the page loaded itself again, which this tab only counts. */
      reloads: 0,
      entries: history,
      addEventListener: (_name: "storage", listener: StorageListener) => {
        listeners.set(tab, listener);
      },
      get location() {
        return history[history.length - 1];
      },
      history: {
        replaceState: (_state: unknown, _title: string, path: string) => {
          history.push(load(path, history.pop()));
        },
      },
      get localStorage() {
        const storage = storageNow();
        if (!storage) throw new Error("The storage is off");
        return {
          getItem: (name: string) => storage.get(name) ?? null,
          setItem: (name: string, text: string) => {
            storage.set(name, text);
            for (const [other, listener] of listeners) {
              if (other !== tab) listener({ key: name, newValue: text });
            }
          },
        };
      },
      fetch: async (path: string, init?: RequestInit) =>
        await this.main.answer(path, init),
    };
    return tab;
  }
}
