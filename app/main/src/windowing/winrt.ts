/**
 * Calls the objects of the Windows Runtime (WinRT) through koffi. Only `text-process.ts` loads it, since a wrong call
 * ends the whole process.
 */

import koffi from "koffi";

type TypeSpec = Parameters<typeof koffi.out>[0];

/** The address of an object or a string of Windows. */
export type Pointer = bigint;

/** A method of an object, by its place in the object's table of methods. */
export interface Method {
  name: string;
  slot: number;
  type: TypeSpec;
}

const POINTER = "void *";
const BYTES = "const uint8_t *";
const outOf = (type: TypeSpec) => koffi.out(koffi.pointer(type));

/** Describes a method that takes `inputs` and writes one value of type `output`. */
export function method(
  name: string,
  slot: number,
  inputs: TypeSpec[] = [],
  output: TypeSpec = POINTER,
): Method {
  const type = koffi.proto("int32_t", [POINTER, ...inputs, outOf(output)]);
  return { name, slot, type };
}

const combase = koffi.load("combase.dll");
const roInitialize = combase.func("RoInitialize", "int32_t", ["int"]);
const roGetActivationFactory = combase.func(
  "RoGetActivationFactory",
  "int32_t",
  [POINTER, BYTES, outOf(POINTER)],
);
const createString = combase.func("WindowsCreateString", "int32_t", [
  "const char16_t *",
  "uint32_t",
  outOf(POINTER),
]);
const deleteString = combase.func("WindowsDeleteString", "int32_t", [POINTER]);
const stringText = combase.func(
  "WindowsGetStringRawBuffer",
  "const char16_t *",
  [POINTER, POINTER],
);
const createMemoryStream = koffi
  .load("shlwapi.dll")
  .func("SHCreateMemStream", POINTER, [BYTES, "uint32_t"]);
const createRandomAccessStream = koffi
  .load("shcore.dll")
  .func("CreateRandomAccessStreamOverStream", "int32_t", [
    POINTER,
    "int",
    BYTES,
    outOf(POINTER),
  ]);

const RELEASE_SLOT = 2;
const RELEASE = koffi.proto("uint32_t", [POINTER]);
const QUERY_INTERFACE = method("QueryInterface", 0, [BYTES]);

const ASYNC_INFO = interfaceId("00000036-0000-0000-c000-000000000046");
const GET_STATUS = method("get_Status", 7, [], "int32_t");
const GET_ERROR_CODE = method("get_ErrorCode", 8, [], "int32_t");
const GET_RESULTS = method("GetResults", 8);
const STARTED = 0;
const COMPLETED = 1;

const RANDOM_ACCESS_STREAM = interfaceId(
  "905a0fe1-bc53-11df-8c49-001e4fc686da",
);

/** Returns the 16 bytes that Windows has for the ID of an interface. */
export function interfaceId(text: string): Buffer {
  const id = Buffer.from(text.replaceAll("-", ""), "hex");
  id.subarray(0, 4).reverse();
  id.subarray(4, 6).reverse();
  id.subarray(6, 8).reverse();
  return id;
}

function check(result: number, name: string) {
  if (result < 0) {
    const code = (result >>> 0).toString(16);
    throw new Error(`Windows failed at ${name} with 0x${code}`);
  }
}

function present(object: Pointer | null, name: string): Pointer {
  if (object === null) throw new Error(`Windows gave nothing for ${name}`);
  return object;
}

function functionAt(object: Pointer, slot: number): Pointer {
  const table: Pointer = koffi.decode(object, POINTER);
  return koffi.decode(table + BigInt(slot * 8), POINTER);
}

function write(object: Pointer, call: Method, inputs: unknown[], out: unknown) {
  const address = functionAt(object, call.slot);
  check(koffi.call(address, call.type, object, ...inputs, out), call.name);
}

/** Lets this thread use WinRT. */
export function initialize(): void {
  const MULTI_THREADED = 1;
  check(roInitialize(MULTI_THREADED), "RoInitialize");
}

/** Returns the number that a method gives. */
export function numberOf(object: Pointer, call: Method): number {
  const out = [0];
  write(object, call, [], out);
  return out[0];
}

/** Returns the text that a method gives. */
export function textOf(object: Pointer, call: Method): string {
  const out: Array<Pointer | null> = [null];
  write(object, call, [], out);
  // An empty string of Windows is a null pointer
  if (out[0] === null) return "";
  try {
    return stringText(out[0], null);
  } finally {
    deleteString(out[0]);
  }
}

/** Fills `bytes` with the structure that a method gives. */
export function fill(object: Pointer, call: Method, bytes: Buffer): void {
  write(object, call, [], bytes);
}

/** The objects and strings that some calls gave, which `close()` releases. */
export class Scope {
  private readonly releases: Array<() => void> = [];

  close(): void {
    for (const release of this.releases.reverse()) release();
    this.releases.length = 0;
  }

  private keep(object: Pointer): Pointer {
    this.releases.push(() => {
      koffi.call(functionAt(object, RELEASE_SLOT), RELEASE, object);
    });
    return object;
  }

  private kept(object: Pointer | null, name: string): Pointer {
    return this.keep(present(object, name));
  }

  /** Returns the object that a method gives, or null for none. */
  find(object: Pointer, call: Method, ...inputs: unknown[]): Pointer | null {
    const out: Array<Pointer | null> = [null];
    write(object, call, inputs, out);
    return out[0] === null ? null : this.keep(out[0]);
  }

  /** Returns the object that a method gives, and throws for none. */
  get(object: Pointer, call: Method, ...inputs: unknown[]): Pointer {
    return present(this.find(object, call, ...inputs), call.name);
  }

  /** Returns the same object with the methods of another interface. */
  as(object: Pointer, id: Buffer): Pointer {
    return this.get(object, QUERY_INTERFACE, id);
  }

  string(text: string): Pointer | null {
    const out: Array<Pointer | null> = [null];
    check(createString(text, text.length, out), "WindowsCreateString");
    this.releases.push(() => deleteString(out[0]));
    return out[0];
  }

  /** Returns the object with the static methods of a class. */
  statics(className: string, id: Buffer): Pointer {
    const out: Array<Pointer | null> = [null];
    check(roGetActivationFactory(this.string(className), id, out), className);
    return this.kept(out[0], className);
  }

  /** Returns a stream with a copy of `bytes`. */
  stream(bytes: Buffer): Pointer {
    const memory = this.kept(
      createMemoryStream(bytes, bytes.length),
      "SHCreateMemStream",
    );
    const name = "CreateRandomAccessStreamOverStream";
    const out: Array<Pointer | null> = [null];
    check(createRandomAccessStream(memory, 0, RANDOM_ACCESS_STREAM, out), name);
    return this.kept(out[0], name);
  }

  /** Waits for the operation that a method starts, and returns the object it gives. */
  async wait(
    object: Pointer,
    call: Method,
    ...inputs: unknown[]
  ): Promise<Pointer> {
    const operation = this.get(object, call, ...inputs);
    const info = this.as(operation, ASYNC_INFO);
    let status = numberOf(info, GET_STATUS);
    while (status === STARTED) {
      // A timer of Windows waits up to 16 ms, longer than most operations take
      await new Promise((resolve) => setImmediate(resolve));
      status = numberOf(info, GET_STATUS);
    }
    if (status !== COMPLETED) {
      check(numberOf(info, GET_ERROR_CODE), call.name);
      throw new Error(`Windows canceled ${call.name}`);
    }
    return this.get(operation, GET_RESULTS);
  }
}
