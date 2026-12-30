import { nextTick } from "vue";
import type { FakeNode } from "./fake-page";

/** The page's document, which Vue asks for the field that has the focus. */
export class FakeDocument extends EventTarget {
  documentElement = { lang: "", style: {} };
  activeElement: FakeInput | null = null;
}

/** An input of the fake page, with the events that a browser sends while a user changes it. */
export class FakeInput extends EventTarget implements FakeNode {
  tag = "input";
  text = "";
  value = "";
  files: File[] = [];
  props: Record<string, unknown> = {};
  style = {};
  children: FakeNode[] = [];
  parent: FakeNode | null = null;

  getRootNode() {
    return document;
  }

  /** Types a text in place of the present one, one key press after the other. */
  async typeText(text: string) {
    this.focus();
    this.value = "";
    for (const key of text) {
      this.value += key;
      await this.send("input");
    }
  }

  async paste(text: string) {
    this.focus();
    this.value = text;
    await this.send("input");
  }

  async pick(file: File) {
    this.files = [file];
    await this.send("input");
  }

  async leave() {
    await this.send("change");
    Object.assign(document, { activeElement: null });
  }

  private focus() {
    Object.assign(document, { activeElement: this });
  }

  /** Sends the event to the listener of `v-model` and to the one in the template, such as `@change`. */
  private async send(type: "input" | "change") {
    const event = new Event(type);
    this.dispatchEvent(event);
    const listener = this.props[type === "input" ? "onInput" : "onChange"];
    if (typeof listener === "function") listener(event);
    await nextTick();
  }
}
