import React from "react";

class FakeNode {
  nodeType: number;
  nodeName: string;
  tagName: string;
  ownerDocument: FakeDocument;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  namespaceURI = "http://www.w3.org/1999/xhtml";
  private _text = "";

  constructor(nodeType: number, nodeName: string, ownerDocument: FakeDocument) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.tagName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null;
  }
  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this._text;
    return this.childNodes.map((child) => child.textContent).join("");
  }
  set textContent(value: string) {
    const text = String(value ?? "");
    this._text = text;
    if (this.nodeType === 1) {
      this.childNodes = [];
      if (text.length > 0) {
        const textNode = this.ownerDocument.createTextNode(text);
        textNode.parentNode = this;
        this.childNodes.push(textNode);
      }
    }
  }
  get nodeValue(): string {
    return this._text;
  }
  set nodeValue(value: string) {
    this._text = String(value ?? "");
  }
  get data(): string {
    return this._text;
  }
  set data(value: string) {
    this._text = String(value ?? "");
  }

  appendChild(child: FakeNode): FakeNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: FakeNode, ref: FakeNode | null): FakeNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild(child: FakeNode): FakeNode {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(): void {}
  removeEventListener(): void {}

  contains(node: FakeNode | null): boolean {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
}

class FakeDocument extends FakeNode {
  documentElement: FakeNode;
  head: FakeNode;
  body: FakeNode;
  defaultView: unknown;

  constructor() {
    super(9, "#document", null as unknown as FakeDocument);
    this.ownerDocument = this;
    this.documentElement = new FakeNode(1, "HTML", this);
    this.head = new FakeNode(1, "HEAD", this);
    this.body = new FakeNode(1, "BODY", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): FakeNode {
    return new FakeNode(1, tag.toUpperCase(), this);
  }
  createElementNS(_ns: string, tag: string): FakeNode {
    return new FakeNode(1, tag.toUpperCase(), this);
  }
  createTextNode(text: string): FakeNode {
    const node = new FakeNode(3, "#text", this);
    node.nodeValue = text;
    return node;
  }
  createComment(text: string): FakeNode {
    const node = new FakeNode(8, "#comment", this);
    node.nodeValue = text;
    return node;
  }
  createDocumentFragment(): FakeNode {
    return new FakeNode(11, "#document-fragment", this);
  }
  querySelector(): null {
    return null;
  }
  getElementById(): null {
    return null;
  }
}

export interface DomTestEnvironment {
  document: FakeDocument;
  createContainer(): Element;
  setScrollY(y: number): void;
  flushRaf(): void;
  runIntervals(): void;
  getIntervalDelays(): number[];
  cleanup(): void;
}

const GLOBAL_KEYS = [
  "React",
  "window",
  "document",
  "HTMLElement",
  "Element",
  "Node",
  "IS_REACT_ACT_ENVIRONMENT",
] as const;

/**
 * Installs a lightweight DOM/window environment for mounting React client
 * components and hooks inside `node:test` without external DOM packages.
 */
export function installDomEnvironment(): DomTestEnvironment {
  const g = globalThis as Record<string, unknown>;
  const previous = new Map<string, unknown>();
  for (const key of GLOBAL_KEYS) {
    if (key in g) previous.set(key, g[key]);
  }

  const doc = new FakeDocument();
  const scrollListeners = new Set<() => void>();
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
  let nextRafId = 1;
  let scrollY = 0;

  const intervals = new Map<number, { cb: () => void; delay: number }>();
  let nextIntervalId = 1;

  const win: Record<string, unknown> = {
    document: doc,
    get scrollY() {
      return scrollY;
    },
    set scrollY(value: number) {
      scrollY = value;
    },
    get pageYOffset() {
      return scrollY;
    },
    addEventListener(type: string, cb: () => void) {
      if (type === "scroll") scrollListeners.add(cb);
    },
    removeEventListener(type: string, cb: () => void) {
      if (type === "scroll") scrollListeners.delete(cb);
    },
    requestAnimationFrame(cb: FrameRequestCallback) {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    },
    cancelAnimationFrame(id: number) {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    },
    setInterval(cb: () => void, delay = 0) {
      const id = nextIntervalId++;
      intervals.set(id, { cb, delay });
      return id;
    },
    clearInterval(id: number) {
      intervals.delete(id);
    },
    setTimeout(cb: (...args: unknown[]) => void, delay?: number) {
      return globalThis.setTimeout(cb, delay);
    },
    clearTimeout(id: ReturnType<typeof globalThis.setTimeout>) {
      globalThis.clearTimeout(id);
    },
    HTMLIFrameElement: class {},
    HTMLElement: FakeNode,
    Element: FakeNode,
    Node: FakeNode,
  };
  doc.defaultView = win;

  g.React = React;
  g.window = win;
  g.document = doc;
  g.HTMLElement = FakeNode;
  g.Element = FakeNode;
  g.Node = FakeNode;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return {
    document: doc,
    createContainer() {
      const container = doc.createElement("div");
      doc.body.appendChild(container);
      return container as unknown as Element;
    },
    setScrollY(y: number) {
      scrollY = y;
      for (const cb of scrollListeners) cb();
    },
    flushRaf() {
      const batch = rafQueue;
      rafQueue = [];
      for (const item of batch) item.cb(performance.now());
    },
    runIntervals() {
      for (const entry of [...intervals.values()]) {
        entry.cb();
      }
    },
    getIntervalDelays() {
      return [...intervals.values()].map((entry) => entry.delay);
    },
    cleanup() {
      scrollListeners.clear();
      rafQueue = [];
      intervals.clear();
      for (const key of GLOBAL_KEYS) {
        if (previous.has(key)) g[key] = previous.get(key);
        else delete g[key];
      }
    },
  };
}
