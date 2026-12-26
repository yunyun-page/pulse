import React from "react";

class FakeClassList {
  private classes = new Set<string>();
  private owner: FakeNode;

  constructor(owner: FakeNode) {
    this.owner = owner;
  }

  private sync(): void {
    this.owner.attributes.set("class", Array.from(this.classes).join(" "));
  }

  add(...names: string[]): void {
    for (const name of names) {
      if (name) this.classes.add(name);
    }
    this.sync();
  }

  remove(...names: string[]): void {
    for (const name of names) {
      this.classes.delete(name);
    }
    this.sync();
  }

  toggle(name: string, force?: boolean): boolean {
    const shouldAdd = force !== undefined ? force : !this.classes.has(name);
    if (shouldAdd) this.classes.add(name);
    else this.classes.delete(name);
    this.sync();
    return shouldAdd;
  }

  contains(name: string): boolean {
    return this.classes.has(name);
  }
}

function matchesSimpleSelector(node: FakeNode, selector: string): boolean {
  if (node.nodeType !== 1) return false;
  const trimmed = selector.trim();
  if (!trimmed) return false;

  // Support comma-separated selectors
  if (trimmed.includes(",")) {
    return trimmed.split(",").some((part) => matchesSimpleSelector(node, part));
  }

  // Parse optional tagName + zero or more [attr] / [attr="val"] predicates
  const tagMatch = /^([a-zA-Z0-9_-]+)?((?:\[[^\]]+\])*)$/.exec(trimmed);
  if (!tagMatch) return false;
  const [, tag, attrPart] = tagMatch;
  if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) {
    return false;
  }
  if (attrPart) {
    const attrRegex = /\[([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
    for (const match of attrPart.matchAll(attrRegex)) {
      const attrName = match[1];
      const expected = match[2] ?? match[3] ?? match[4];
      const actual = node.getAttribute(attrName);
      if (expected === undefined) {
        if (actual === null) return false;
      } else if (actual !== expected) {
        return false;
      }
    }
  }
  return true;
}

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
  classList: FakeClassList;
  private _text = "";
  private _value = "";
  private _disabled = false;
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(nodeType: number, nodeName: string, ownerDocument: FakeDocument) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.tagName = nodeName;
    this.ownerDocument = ownerDocument;
    this.classList = new FakeClassList(this);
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
  get value(): string {
    return this._value;
  }
  set value(val: string) {
    this._value = String(val ?? "");
  }
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(val: boolean) {
    this._disabled = Boolean(val);
    if (this._disabled) {
      this.attributes.set("disabled", "");
      if (this.ownerDocument?.activeElement === this) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
      }
    } else {
      this.attributes.delete("disabled");
    }
  }
  get className(): string {
    return this.attributes.get("class") ?? "";
  }
  set className(val: string) {
    this.attributes.set("class", String(val ?? ""));
  }
  get id(): string {
    return this.attributes.get("id") ?? "";
  }
  set id(val: string) {
    this.attributes.set("id", String(val ?? ""));
  }
  get tabIndex(): number {
    const raw = this.attributes.get("tabindex");
    return raw !== undefined ? Number(raw) : -1;
  }
  set tabIndex(val: number) {
    this.attributes.set("tabindex", String(val));
  }

  focus(): void {
    if (this._disabled) return;
    if (this.ownerDocument) {
      this.ownerDocument.activeElement = this;
    }
  }

  blur(): void {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
  }

  matches(selector: string): boolean {
    return matchesSimpleSelector(this, selector);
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
    if (
      this.ownerDocument?.activeElement &&
      child.contains(this.ownerDocument.activeElement)
    ) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
    child.parentNode = null;
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    if (name === "disabled") {
      this._disabled = true;
      if (this.ownerDocument?.activeElement === this) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
      }
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === "disabled") {
      this._disabled = false;
    }
  }

  addEventListener(type: string, cb: (event: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }

  removeEventListener(type: string, cb: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  dispatchEvent(event: {
    type: string;
    bubbles?: boolean;
    cancelable?: boolean;
    target?: unknown;
    currentTarget?: unknown;
    defaultPrevented?: boolean;
    preventDefault?: () => void;
    stopPropagation?: () => void;
    [key: string]: unknown;
  }): boolean {
    let stopped = false;
    const evt = {
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      ...event,
      target: event.target ?? this,
      preventDefault() {
        evt.defaultPrevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
    };
    let cur: FakeNode | null = this;
    while (cur && !stopped) {
      evt.currentTarget = cur;
      const set = cur.listeners.get(evt.type);
      if (set) {
        for (const cb of [...set]) {
          cb(evt);
        }
      }
      if (!evt.bubbles) break;
      cur = cur.parentNode;
    }
    return !evt.defaultPrevented;
  }

  click(): void {
    if (this._disabled) return;
    this.dispatchEvent({ type: "click", bubbles: true, cancelable: true });
  }

  querySelectorAll(selector: string): FakeNode[] {
    const results: FakeNode[] = [];
    const walk = (node: FakeNode) => {
      for (const child of node.childNodes) {
        if (matchesSimpleSelector(child, selector)) {
          results.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return results;
  }

  querySelector(selector: string): FakeNode | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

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
  activeElement: FakeNode;
  visibilityState = "visible";
  defaultView: unknown;

  constructor() {
    super(9, "#document", null as unknown as FakeDocument);
    this.ownerDocument = this;
    this.documentElement = new FakeNode(1, "HTML", this);
    this.head = new FakeNode(1, "HEAD", this);
    this.body = new FakeNode(1, "BODY", this);
    this.activeElement = this.body;
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.childNodes.push(this.documentElement);
    this.documentElement.parentNode = this;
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
  getElementById(id: string): FakeNode | null {
    return this.querySelector(`[id="${id}"]`);
  }
}

export interface DomTestEnvironment {
  document: FakeDocument;
  createContainer(): Element;
  setScrollY(y: number): void;
  dispatchWindowEvent(type: string, event?: Record<string, unknown>): void;
  dispatchDocumentEvent(type: string, event?: Record<string, unknown>): void;
  flushRaf(): void;
  runIntervals(): void;
  getIntervalDelays(): number[];
  cleanup(): void;
}

const GLOBAL_KEYS = [
  "React",
  "window",
  "self",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "Element",
  "Node",
  "Event",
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
  const scrollListeners = new Set<(event: unknown) => void>();
  const windowListeners = new Map<string, Set<(event: unknown) => void>>();
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
  let nextRafId = 1;
  let scrollY = 0;

  const intervals = new Map<number, { cb: () => void; delay: number }>();
  let nextIntervalId = 1;
  const storage = new Map<string, string>();
  const loc = {
    pathname: "/ai",
    search: "",
    hash: "",
    href: "https://pulse.yunyun.page/ai",
  };

  const win: Record<string, unknown> = {
    document: doc,
    location: loc,
    history: {
      pushState(_state: unknown, _title: string, url?: string | URL | null) {
        if (typeof url === "string") {
          const parsed = new URL(url, "https://pulse.yunyun.page");
          loc.pathname = parsed.pathname;
          loc.search = parsed.search;
          loc.hash = parsed.hash;
          loc.href = parsed.href;
          for (const cb of windowListeners.get("historychange") ?? []) cb();
        }
      },
      replaceState(_state: unknown, _title: string, url?: string | URL | null) {
        if (typeof url === "string") {
          const parsed = new URL(url, "https://pulse.yunyun.page");
          loc.pathname = parsed.pathname;
          loc.search = parsed.search;
          loc.hash = parsed.hash;
          loc.href = parsed.href;
          for (const cb of windowListeners.get("historychange") ?? []) cb();
        }
      },
    },
    localStorage: {
      getItem(key: string) {
        return storage.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        storage.set(key, String(value));
      },
      removeItem(key: string) {
        storage.delete(key);
      },
    },
    matchMedia() {
      return {
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      };
    },
    get scrollY() {
      return scrollY;
    },
    set scrollY(value: number) {
      scrollY = value;
    },
    get pageYOffset() {
      return scrollY;
    },
    addEventListener(type: string, cb: (event: unknown) => void) {
      if (type === "scroll") {
        scrollListeners.add(cb);
        return;
      }
      let set = windowListeners.get(type);
      if (!set) {
        set = new Set();
        windowListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener(type: string, cb: (event: unknown) => void) {
      if (type === "scroll") {
        scrollListeners.delete(cb);
        return;
      }
      windowListeners.get(type)?.delete(cb);
    },
    requestAnimationFrame(cb: FrameRequestCallback) {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    },
    cancelAnimationFrame(id: number) {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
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
    HTMLInputElement: FakeNode,
    HTMLButtonElement: FakeNode,
    Element: FakeNode,
    Node: FakeNode,
    Event: globalThis.Event,
  };
  doc.defaultView = win;

  g.React = React;
  g.window = win;
  g.self = win;
  g.document = doc;
  g.HTMLElement = FakeNode;
  g.HTMLInputElement = FakeNode;
  g.HTMLButtonElement = FakeNode;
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
      const set = windowListeners.get("scroll");
      if (set) {
        for (const cb of [...set]) cb({ type: "scroll" });
      }
    },
    dispatchWindowEvent(type: string, event: Record<string, unknown> = {}) {
      const set = windowListeners.get(type);
      if (set) {
        for (const cb of [...set]) cb({ type, ...event });
      }
    },
    dispatchDocumentEvent(type: string, event: Record<string, unknown> = {}) {
      doc.dispatchEvent({ type, ...event });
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
      windowListeners.clear();
      rafQueue = [];
      intervals.clear();
      for (const key of GLOBAL_KEYS) {
        if (previous.has(key)) g[key] = previous.get(key);
        else delete g[key];
      }
    },
  };
}
