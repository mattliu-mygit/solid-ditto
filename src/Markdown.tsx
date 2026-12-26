import type { Element, ElementContent, Properties, RootContent } from "hast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { createEffect, createMemo, createSignal, Errored, For, Show, untrack } from "solid-js";
import { Dynamic, type JSX } from "@solidjs/web";
import { unified } from "unified";
import { CopyButton } from "./CopyButton";
import { highlightCode, type CodeToken } from "./highlight";

// remark-rehype drops raw HTML, so HTML in a message never reaches the page.
const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype);
const MAX_HIGHLIGHT_LENGTH = 16_384;
const tableParts = new Set(["table", "thead", "tbody", "tfoot", "tr"]);

/**
 * The most recent texts' blocks, so a message drawn again, as when a chat shows older messages,
 * parses once: at most PARSED_CHARS characters of text in all, whose trees take tens of times as
 * much memory.
 */
const PARSED_CHARS = 1_000_000;
const parsedCache = new Map<string, RootContent[]>();
let parsedChars = 0;

/**
 * Markdown's blocks, parsed once per text: a Map keeps its keys in the order they were set, so
 * the first key is the text used longest ago. Nothing changes the blocks once parsed.
 */
function parsed(content: string): RootContent[] {
  const cached = parsedCache.get(content);
  if (cached) {
    parsedCache.delete(content);
    parsedCache.set(content, cached);
    return cached;
  }
  const blocks = processor.runSync(processor.parse(content)).children;
  parsedCache.set(content, blocks);
  parsedChars += content.length;
  for (const text of parsedCache.keys()) {
    if (parsedChars <= PARSED_CHARS) break;
    forget(text);
  }
  return blocks;
}

function forget(text: string) {
  if (parsedCache.delete(text)) parsedChars -= text.length;
}

/** What a fence renderer gets: the code between the fences, its language, and whether the closing fence has arrived. */
export interface FenceProps {
  code: string;
  language: string;
  /** False while the closing fence hasn't arrived, as in a streaming reply. */
  closed: boolean;
}

export interface MarkdownProps {
  /** Markdown source, such as a model's reply. It is untrusted: it cannot run code, embed pages, or load images. */
  content: string;
  /**
   * Renderers for fenced code blocks by language, in place of the code block, such as
   * `{ "ditto-view": (fence) => <ViewBlock source={fence.code} streaming={!fence.closed} /> }`.
   */
  fences?: Record<string, (props: FenceProps) => JSX.Element>;
}

/** What rendering a node needs from the Markdown around it. */
interface Context {
  content: string;
  fences?: MarkdownProps["fences"];
}

/**
 * Renders untrusted Markdown with GitHub's extensions. HTTP(S) links open in a new window; fragment
 * links stay on the page; other links are plain text. Images show as their alt text. Code blocks
 * can be copied and are highlighted once their text stops changing for a moment.
 */
export function Markdown(props: MarkdownProps) {
  // A memo of the text first, so a new copy of the same text, as a chat's re-read hands over,
  // parses nothing.
  const content = createMemo(() => props.content);
  let drawnText: string | undefined;
  let drawn: readonly RootContent[] = [];
  const blocks = createMemo(() => {
    const text = content();
    // A streaming reply grows: the text it replaces won't be drawn again, so it leaves the cache.
    if (drawnText !== undefined && text !== drawnText && text.startsWith(drawnText)) forget(drawnText);
    drawnText = text;
    // A block that parses as it did before is the same object, so its row draws nothing again.
    const next = parsed(text).map((block, index) => reuse(drawn[index], block));
    drawn = next;
    return next;
  });
  // Rows are matched by position, so a block that didn't change keeps its elements: a selection
  // in it, and a code block's colors, survive the chunks of a streaming reply.
  return (
    <div class="pt-markdown">
      <For each={blocks()} keyed={false}>
        {(block) => <Block node={block()} context={props} />}
      </For>
    </div>
  );
}

function Block(props: { node: RootContent; context: Context }) {
  const code = createMemo(() => (props.node.type === "element" ? codeOf(props.node) : null));
  return (
    <Show when={code()} fallback={props.node.type === "doctype" ? null : <NodeView node={props.node} context={props.context} />}>
      {(found) => <Fence element={props.node as Element} code={found().code} language={found().language} context={props.context} />}
    </Show>
  );
}

/**
 * Elements that hold blocks, such as a list's items, or rows: one that a chunk changes keeps its
 * element, and its children are matched by position, so the items before the one that grows stay
 * put. Other elements are drawn again whole when they change, as a paragraph is.
 */
const CONTAINERS = new Set(["ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tfoot", "tr", "section"]);

type Node = RootContent | ElementContent;

/** Whether two parsed nodes draw the same: the same kind, tag, attributes, text, place in the text, and children. */
function same(a: Node, b: Node): boolean {
  if (a === b) return true;
  if (a.type !== b.type || a.position?.start.offset !== b.position?.start.offset || a.position?.end.offset !== b.position?.end.offset) return false;
  if (a.type === "element") {
    const other = b as Element;
    return a.tagName === other.tagName && sameProperties(a.properties, other.properties) && a.children.length === other.children.length && a.children.every((child, index) => same(child, other.children[index]));
  }
  return "value" in a && "value" in b ? a.value === b.value : true;
}

function sameProperties(a: Properties, b: Properties): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  return names.every((name) => {
    const x = a[name];
    const y = b[name];
    return Array.isArray(x) && Array.isArray(y) ? x.length === y.length && x.every((item, index) => item === y[index]) : x === y;
  });
}

/**
 * The node to draw for `next`, which took `old`'s place: `old` itself when it draws the same, and
 * for a container whose tag and attributes stayed, a copy whose unchanged children are `old`'s.
 */
function reuse<N extends Node>(old: Node | undefined, next: N): N {
  if (!old) return next;
  if (same(old, next)) return old as N;
  if (old.type !== "element" || next.type !== "element" || old.tagName !== next.tagName || !CONTAINERS.has(next.tagName) || !sameProperties(old.properties, next.properties)) return next;
  return { ...next, children: next.children.map((child, index) => reuse(old.children[index], child)) };
}

/** What a container is keyed by: its tag and attributes, which make its element. */
const containerKey = (node: Node): string | false => (node.type === "element" && CONTAINERS.has(node.tagName) ? `${node.tagName} ${JSON.stringify(node.properties)}` : false);

/** One node: a container keeps its element while its key stays and matches its children by position; anything else is drawn again when it changes. */
function NodeView(props: { node: Node; context: Context }) {
  return (
    <Show when={containerKey(props.node)} keyed fallback={<>{props.node.type === "doctype" ? null : renderNode(props.node, props.context)}</>}>
      {(_key: string) => <Container node={props.node as Element} context={props.context} />}
    </Show>
  );
}

function Container(props: { node: Element; context: Context }) {
  const children = () => (tableParts.has(props.node.tagName) ? props.node.children.filter((child) => child.type !== "text" || child.value.trim() !== "") : props.node.children);
  const element = untrack(() => props.node);
  const inner = (
    <Dynamic component={element.tagName} {...attributes(element.properties)}>
      <For each={children()} keyed={false}>
        {(child) => <Child node={child()} context={props.context} />}
      </For>
    </Dynamic>
  );
  return element.tagName === "table" ? <div class="pt-markdown-table">{inner}</div> : inner;
}

/** A container's child: a code block among a list's items is a Fence, as at the top. */
function Child(props: { node: ElementContent; context: Context }) {
  const code = createMemo(() => (props.node.type === "element" ? codeOf(props.node) : null));
  return (
    <Show when={code()} fallback={<NodeView node={props.node} context={props.context} />}>
      {(found) => <Fence element={props.node as Element} code={found().code} language={found().language} context={props.context} />}
    </Show>
  );
}

/** A fenced code block: the app's renderer for its language, else the code block. A renderer that throws draws the code block, and the rest of the message keeps updating. */
function Fence(props: { element: Element; code: string; language: string; context: Context }) {
  const renderer = () => {
    const fences = props.context.fences;
    return fences && Object.hasOwn(fences, props.language) ? fences[props.language] : undefined;
  };
  const codeBlock = () => <CodeBlock code={props.code} language={props.language} />;
  return (
    <Show when={renderer()} fallback={codeBlock()}>
      {(render) => (
        <Errored fallback={codeBlock()}>
          <Dynamic component={render()} code={props.code} language={props.language} closed={closed(props.element, props.context.content)} />
        </Errored>
      )}
    </Show>
  );
}

/** Whether a code block's closing fence is in the source: its last line is a fence of the opening fence's character, at least as long. */
function closed(element: Element, content: string): boolean {
  const { start, end } = element.position ?? {};
  if (start?.offset === undefined || end?.offset === undefined) return true;
  const lines = content.slice(start.offset, end.offset).split("\n");
  const open = /^[ \t>]*(`{3,}|~{3,})/.exec(lines[0])?.[1];
  const close = /^[ \t>]*(`{3,}|~{3,})\s*$/.exec(lines[lines.length - 1])?.[1];
  return lines.length > 1 && !!open && !!close && close[0] === open[0] && close.length >= open.length;
}

function renderNode(node: ElementContent, context: Context): JSX.Element {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return null;
  // Line breaks between table rows and cells are not content, and a table cannot hold text there.
  const children = () =>
    (tableParts.has(node.tagName) ? node.children.filter((child) => child.type !== "text" || child.value.trim() !== "") : node.children).map((child) => renderNode(child, context));
  switch (node.tagName) {
    case "pre": {
      const code = codeOf(node);
      return code ? <Fence element={node} code={code.code} language={code.language} context={context} /> : <pre>{children()}</pre>;
    }
    case "img":
      return <span class="pt-markdown-image">{node.properties.alt ? `[Image: ${String(node.properties.alt)}]` : "[Image]"}</span>;
    case "a": {
      const href = typeof node.properties.href === "string" ? node.properties.href : "";
      if (href.startsWith("#")) return <a {...attributes(node.properties)}>{children()}</a>;
      if (/^https?:\/\//i.test(href)) {
        return (
          <a {...attributes(node.properties)} target="_blank" rel="noreferrer noopener">
            {children()}
          </a>
        );
      }
      return <span>{children()}</span>;
    }
    case "table":
      return (
        <div class="pt-markdown-table">
          <table>{children()}</table>
        </div>
      );
    default:
      return (
        <Dynamic component={node.tagName} {...attributes(node.properties)}>
          {children()}
        </Dynamic>
      );
  }
}

/** The code and language of a fenced code block, which remark-rehype draws as pre > code.language-x. */
function codeOf(element: Element): { code: string; language: string } | null {
  if (element.tagName !== "pre") return null;
  const code = element.children.find((child): child is Element => child.type === "element" && child.tagName === "code");
  if (!code) return null;
  const classes = Array.isArray(code.properties.className) ? code.properties.className.map(String) : [];
  const language = classes.find((name) => name.startsWith("language-"))?.slice("language-".length) ?? "";
  return { code: code.children.map((child) => (child.type === "text" ? child.value : "")).join(""), language };
}

/** hast's property names as HTML attributes: className is class, dataFootnoteRef is data-footnote-ref. */
function attributes(properties: Properties): Record<string, string | true> {
  const result: Record<string, string | true> = {};
  for (const [name, value] of Object.entries(properties)) {
    if (value === null || value === undefined || value === false) continue;
    const attribute =
      name === "className"
        ? "class"
        : /^(data|aria)[A-Z]/.test(name)
          ? name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
          : name.toLowerCase();
    result[attribute] = value === true ? true : Array.isArray(value) ? value.join(" ") : String(value);
  }
  return result;
}

function CodeBlock(props: { code: string; language: string }) {
  const [highlighted, setHighlighted] = createSignal<{ code: string; language: string; lines: CodeToken[][] } | null>(null);
  // The text shows at once; only the colors wait until the code has not changed for 100 ms.
  // A memo that changes only with the code or language, since an effect reruns on every change it reads.
  const source = createMemo(() => ({ code: props.code, language: props.language }), {
    equals: (previous, next) => previous.code === next.code && previous.language === next.language,
  });
  createEffect(
    source,
    ({ code, language }) => {
      if (!language || code.length > MAX_HIGHLIGHT_LENGTH) return;
      let current = true;
      const timer = setTimeout(() => {
        void highlightCode(code, language).then((lines) => {
          if (current && lines) setHighlighted({ code, language, lines });
        });
      }, 100);
      return () => {
        current = false;
        clearTimeout(timer);
      };
    },
  );
  const lines = () => {
    const current = highlighted();
    return current && current.code === props.code && current.language === props.language ? current.lines : null;
  };
  return (
    <div class="pt-code-block">
      <div class="pt-code-toolbar">
        <span>{props.language || "Code"}</span>
        <CopyButton content={props.code} label="Copy code" />
      </div>
      <pre>
        <code class={props.language ? `language-${props.language}` : undefined}>
          <Show when={lines()} fallback={props.code}>
            {(tokens) => (
              <For each={tokens()}>
                {(line, index) => (
                  <>
                    {index() > 0 ? "\n" : ""}
                    <For each={line}>{(token) => <span style={token.color ? { color: token.color } : undefined}>{token.content}</span>}</For>
                  </>
                )}
              </For>
            )}
          </Show>
        </code>
      </pre>
    </div>
  );
}
