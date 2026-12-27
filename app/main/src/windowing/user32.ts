/** The functions of Windows itself that main calls and Electron has no method for. */
export interface User32 {
  /** Puts the mouse at a place in real pixels, and returns whether it did. */
  setCursorPos: (x: number, y: number) => boolean;
  /** Sets a named value on a window, and returns whether it did. */
  setProp: (window: bigint, name: string, value: number) => boolean;
}

/** Loads them, on Windows only. It rejects when Windows or koffi cannot. */
export async function openUser32(): Promise<User32> {
  const { default: koffi } = await import("koffi");
  const user32 = koffi.load("user32.dll");
  const setCursorPos = user32.func("int __stdcall SetCursorPos(int, int)");
  const setProp = user32.func(
    "int __stdcall SetPropW(intptr_t, const char16_t *, intptr_t)",
  );
  return {
    setCursorPos: (x, y) => setCursorPos(x, y) !== 0,
    setProp: (window, name, value) => setProp(window, name, value) !== 0,
  };
}
