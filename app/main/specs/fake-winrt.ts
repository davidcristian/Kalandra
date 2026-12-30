/** Stands in for koffi and the text recognition of Windows, and counts the objects and strings that are not released. */

type Out = Array<bigint | number | null>;
type Call = (...args: never[]) => number;

const TABLE = 0x1000n;
const [STARTED, COMPLETED, CANCELED, FAILED] = [0, 1, 2, 3];
const NOT_AN_IMAGE = 0x88982f50 | 0;

/** A word with its box: x, y, width and height. */
type Word = [text: string, x: number, y: number, width: number, height: number];

class FakeWindows {
  /** The languages with a recognizer. */
  installed = ["en-US"];
  ownRecognizer = false;
  lines: Array<{ text: string; words: Word[] }> = [];
  /** The angle by which Windows turns an image, in degrees, or null for none. */
  angle: number | null = null;
  /** The size of every image. */
  size = { width: 200, height: 100 };
  /** How often an operation is asked for its status before it ends. */
  polls = 2;
  cancels = false;
  /** The languages that were asked for, in order, with `own` for those of the user. */
  readonly asked: string[] = [];
  /** The images that were read. */
  readonly images: string[] = [];

  private readonly objects = new Map<bigint, Record<number, Call>>();
  private readonly references = new Map<bigint, number>();
  private readonly strings = new Map<bigint, string>();
  private last = 0n;

  /** The number of objects and strings that the app holds. */
  get held() {
    let sum = this.strings.size;
    for (const count of this.references.values()) sum += count;
    return sum;
  }

  private place() {
    return (this.last += 0x10000n);
  }

  private hold(object: bigint) {
    this.references.set(object, (this.references.get(object) ?? 0) + 1);
    return object;
  }

  private object(methods: Record<number, Call>): bigint {
    const place = this.place();
    this.objects.set(place, {
      0: (_id: Buffer, out: Out) => this.give(out, this.hold(place)),
      2: () => {
        const count = this.references.get(place) ?? 0;
        if (count === 0) throw new Error("released once too often");
        this.references.set(place, count - 1);
        return count - 1;
      },
      ...methods,
    });
    return this.hold(place);
  }

  private give(out: Out, value: bigint | number | null) {
    out[0] = value;
    return 0;
  }

  private string(text: string) {
    const place = this.place();
    this.strings.set(place, text);
    return place;
  }

  private operation(result: () => bigint, error = 0) {
    let polls = 0;
    const end = error ? FAILED : this.cancels ? CANCELED : COMPLETED;
    const status = () => (polls++ < this.polls ? STARTED : end);
    const operation = this.object({
      8: (out: Out) => this.give(out, result()),
    });
    const info = this.object({
      7: (out: Out) => this.give(out, status()),
      8: (out: Out) => this.give(out, error),
    });
    this.references.set(info, 0);
    this.objects.set(operation, {
      ...this.objects.get(operation),
      0: (_id: Buffer, out: Out) => this.give(out, this.hold(info)),
    });
    return operation;
  }

  private list<T>(items: T[], object: (item: T) => bigint) {
    return this.object({
      6: (i: number, out: Out) => this.give(out, object(items[i])),
      7: (out: Out) => this.give(out, items.length),
    });
  }

  private word([text, ...box]: Word) {
    return this.object({
      6: (rect: Buffer) => {
        box.forEach((n, i) => rect.writeFloatLE(n, i * 4));
        return 0;
      },
      7: (out: Out) => this.give(out, this.string(text)),
    });
  }

  private reference(value: number) {
    return this.object({ 6: (out: Out) => this.give(out, value) });
  }

  private bitmap() {
    return this.object({
      8: (out: Out) => this.give(out, this.size.width),
      9: (out: Out) => this.give(out, this.size.height),
    });
  }

  private result() {
    const line = ({ text, words }: (typeof this.lines)[number]) =>
      this.object({
        6: (out: Out) =>
          this.give(
            out,
            this.list(words, (word) => this.word(word)),
          ),
        7: (out: Out) => this.give(out, text ? this.string(text) : null),
      });
    return this.object({
      6: (out: Out) => this.give(out, this.list(this.lines, line)),
      7: (out: Out) =>
        this.give(out, this.angle === null ? null : this.reference(this.angle)),
    });
  }

  private engine() {
    return this.object({
      6: (_bitmap: bigint, out: Out) =>
        this.give(
          out,
          this.operation(() => this.result()),
        ),
    });
  }

  private decoder() {
    return this.object({
      7: (format: number, alpha: number, out: Out) => {
        if (format !== 87 || alpha !== 0) throw new Error("another format");
        return this.give(
          out,
          this.operation(() => this.bitmap()),
        );
      },
    });
  }

  private statics(name: string) {
    switch (name) {
      case "Windows.Globalization.Language":
        return this.object({
          6: (tag: bigint, out: Out) => {
            this.asked.push(this.strings.get(tag) ?? "no string");
            return this.give(out, this.object({}));
          },
        });
      case "Windows.Media.Ocr.OcrEngine":
        return this.object({
          9: (_language: bigint, out: Out) => {
            const isThere = this.installed.includes(this.asked.at(-1) ?? "");
            return this.give(out, isThere ? this.engine() : null);
          },
          10: (out: Out) => {
            this.asked.push("own");
            return this.give(out, this.ownRecognizer ? this.engine() : null);
          },
        });
      case "Windows.Graphics.Imaging.BitmapDecoder":
        return this.object({
          14: (_stream: bigint, out: Out) => {
            const isImage = this.images.at(-1) !== "broken";
            return this.give(
              out,
              this.operation(() => this.decoder(), isImage ? 0 : NOT_AN_IMAGE),
            );
          },
        });
      default:
        throw new Error(`no class ${name}`);
    }
  }

  private readonly functions: Record<string, unknown> = {
    RoInitialize: () => 0,
    RoGetActivationFactory: (name: bigint, _id: Buffer, out: Out) =>
      this.give(out, this.statics(this.strings.get(name) ?? "")),
    WindowsCreateString: (text: string, length: number, out: Out) =>
      this.give(out, this.string(text.slice(0, length))),
    WindowsDeleteString: (place: bigint) => {
      if (!this.strings.delete(place)) throw new Error("no such string");
      return 0;
    },
    WindowsGetStringRawBuffer: (place: bigint) => this.strings.get(place),
    SHCreateMemStream: (bytes: Buffer, length: number) => {
      this.images.push(bytes.toString("utf8", 0, length));
      return this.object({});
    },
    CreateRandomAccessStreamOverStream: (
      _memory: bigint,
      _options: number,
      _id: Buffer,
      out: Out,
    ) => this.give(out, this.object({})),
  };

  /** The part of koffi that the app calls. */
  readonly koffi = {
    out: (type: unknown) => type,
    pointer: (type: unknown) => type,
    proto: (result: unknown) => result,
    load: () => ({ func: (name: string) => this.functions[name] }),
    // An object starts with the address of its table, and the table has the address of each method
    decode: (address: bigint) =>
      this.objects.has(address) ? address + TABLE : address,
    call: (
      address: bigint,
      _type: unknown,
      object: bigint,
      ...args: never[]
    ) => {
      if (!this.references.get(object)) throw new Error("a released object");
      const slot = Number(address - object - TABLE) / 8;
      const call = this.objects.get(object)?.[slot];
      if (!call) throw new Error(`no method ${slot}`);
      return call(...args);
    },
  };
}

export const windows = new FakeWindows();
