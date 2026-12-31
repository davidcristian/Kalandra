import { createRenderer } from "vue";
import { FakeInput } from "./fake-input";

/** An element, text or comment of the fake page, with the props and the display that Vue sets on it. */
export interface FakeNode {
  tag: string;
  /** The address the page sets on a web view. */
  src?: string;
  text: string;
  props: Record<string, unknown>;
  style: { display?: string };
  children: FakeNode[];
  parent: FakeNode | null;
}

export function fakeNode(tag: string, text = ""): FakeNode {
  return { tag, text, props: {}, style: {}, children: [], parent: null };
}

function detach(node: FakeNode) {
  node.parent?.children.splice(node.parent.children.indexOf(node), 1);
  node.parent = null;
}

export const { createApp } = createRenderer<FakeNode, FakeNode>({
  createElement: (tag) => (tag === "input" ? new FakeInput() : fakeNode(tag)),
  createText: (text) => fakeNode("#text", text),
  createComment: (text) => fakeNode("#comment", text),
  insert(node, parent, anchor) {
    detach(node);
    const at = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(at === -1 ? parent.children.length : at, 0, node);
    node.parent = parent;
  },
  remove: detach,
  setText(node, text) {
    node.text = text;
  },
  setElementText(element, text) {
    element.children = [];
    if (text) {
      const node = fakeNode("#text", text);
      node.parent = element;
      element.children.push(node);
    }
  },
  parentNode: (node) => node.parent,
  nextSibling(node) {
    const siblings = node.parent?.children ?? [];
    return siblings[siblings.indexOf(node) + 1] ?? null;
  },
  patchProp(element, key, _prev, next) {
    element.props[key] = next;
    if (element instanceof FakeInput && key === "value") {
      element.value = String(next);
    }
  },
});

/** Returns the nodes under `root` in document order. */
export function descendants(root: FakeNode): FakeNode[] {
  return root.children.flatMap((child) => [child, ...descendants(child)]);
}
