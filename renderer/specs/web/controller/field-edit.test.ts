import { describe, expect, it, vi } from "vitest";
import {
  asField,
  changeField,
  type Field,
  isTextField,
} from "@/web/controller/field-edit";
import type { Direction } from "@/web/controller/nearest";

const element = (props: object) => props as HTMLInputElement; // Node has no elements

function numberField(props: { value: string; [key: string]: string }) {
  const sent = vi.fn();
  const field = element({
    tagName: "INPUT",
    type: "number",
    min: "",
    max: "",
    step: "",
    ...props,
    dispatchEvent: (event: Event) => {
      sent(event.type);
    },
  });
  return { field, sent };
}

describe("changeField", () => {
  it.each<[Direction, string]>([
    ["up", "6"],
    ["down", "4"],
    ["left", "-5"],
    ["right", "15"],
  ])("changes a number with %s to %s", (direction, value) => {
    const { field, sent } = numberField({ value: "5", step: "any" });
    changeField(field, direction);
    expect(field.value).toBe(value);
    expect(sent.mock.calls).toEqual([["input"]]);
  });

  it.each([
    [{ value: "1.1", step: "0.1" }, "up", "1.2"],
    [{ value: "9", max: "10" }, "right", "10"],
    [{ value: "3", min: "2" }, "left", "2"],
    [{ value: "", min: "7" }, "up", "8"],
    [{ value: "20", max: "10" }, "up", "20"],
    [{ value: "20", max: "10" }, "down", "19"],
  ] as const)("changes %o with %s to %s", (props, direction, value) => {
    const { field } = numberField(props);
    changeField(field, direction);
    expect(field.value).toBe(value);
  });

  it("starts an empty maximum at the minimum beside it", () => {
    const { field } = numberField({ value: "" });
    const inputs = [{ value: "11.5" }, field];
    Object.assign(field, {
      parentElement: { querySelectorAll: () => inputs },
    });
    changeField(field, "up");
    expect(field.value).toBe("12.5");
  });

  it("picks the next choice that is not disabled, and stays at the end", () => {
    const sent = vi.fn();
    const props = {
      tagName: "SELECT",
      selectedIndex: 0,
      options: [{}, { disabled: true }, {}],
      dispatchEvent: (event: Event) => {
        sent(event.type);
      },
    };
    const field: Field = element(props);

    changeField(field, "down");
    expect(props.selectedIndex).toBe(2);
    changeField(field, "right");
    expect(props.selectedIndex).toBe(2);
    changeField(field, "up");
    expect(props.selectedIndex).toBe(0);
    expect(sent.mock.calls).toEqual([["change"], ["change"]]);
  });
});

describe("the kind of a field", () => {
  it.each([
    [{ tagName: "SELECT" }, true, false],
    [{ tagName: "INPUT", type: "number" }, true, false],
    [{ tagName: "INPUT", type: "text" }, false, true],
    [{ tagName: "TEXTAREA" }, false, true],
    [{ tagName: "INPUT", type: "file" }, false, false],
    [{ tagName: "BUTTON" }, false, false],
  ])("of %o: value %s, text %s", (props, hasValue, hasText) => {
    expect(asField(element(props)) !== null).toBe(hasValue);
    expect(isTextField(element(props))).toBe(hasText);
  });
});
