/** Changes the value of a field with the directions of a controller, as typing or picking it would. */

import type { Direction } from "./nearest";

export type Field = HTMLInputElement | HTMLSelectElement;

/** Returns the element as a field whose value the directions change, or null for another element. */
export function asField(element: Element): Field | null {
  if (element.tagName === "SELECT") return element as HTMLSelectElement;
  if (element.tagName !== "INPUT") return null;
  const input = element as HTMLInputElement;
  return input.type === "number" ? input : null;
}

/** Returns whether the element takes typed text. */
export function isTextField(element: Element): boolean {
  if (element.tagName === "TEXTAREA") return true;
  if (element.tagName !== "INPUT") return false;
  return ["text", "search", "url"].includes((element as HTMLInputElement).type);
}

/** Up and down change the value by one step or choice, and left and right by ten steps of a number. */
export function changeField(field: Field, direction: Direction): void {
  if (field.tagName === "SELECT") {
    const by = direction === "up" || direction === "left" ? -1 : 1;
    pickOption(field as HTMLSelectElement, by);
  } else {
    const steps = { up: 1, down: -1, left: -10, right: 10 }[direction];
    addSteps(field as HTMLInputElement, steps);
  }
}

function pickOption(select: HTMLSelectElement, by: number): void {
  let at = select.selectedIndex + by;
  while (select.options[at]?.disabled) at += by;
  if (at < 0 || at >= select.options.length) return;
  select.selectedIndex = at;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Returns the value of another number beside the field, so an empty maximum starts at the minimum of its filter. */
function besideValue(input: HTMLInputElement): string | undefined {
  const fields =
    input.parentElement?.querySelectorAll<HTMLInputElement>(
      "input[type=number]",
    );
  return [...(fields ?? [])].find(({ value }) => value !== "")?.value;
}

function addSteps(input: HTMLInputElement, steps: number): void {
  // A step of "any", and a field without one, count as 1
  const step = Number(input.step) || 1;
  const min = input.min === "" ? -Infinity : Number(input.min);
  const max = input.max === "" ? Infinity : Number(input.max);
  const start = Number(input.value || besideValue(input) || Math.max(min, 0));
  // A value typed outside the limits stays there until a step brings it back
  const value = Math.min(
    Math.max(start + step * steps, Math.min(min, start)),
    Math.max(max, start),
  );
  input.value = String(Number(value.toFixed(4)));
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
