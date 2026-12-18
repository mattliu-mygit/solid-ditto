import { applyTheme, type ThemeMode } from "../themeMode";
import { CallError, PROTOCOL_VERSION, readHostMessage, type PageMessage } from "./protocol";

/** How the page reaches its host: in Prompting Time, the parent window (parentLink); in tests and
 * dev servers, createFakeHost. */
export interface HostLink {
  post(message: unknown): void;
  /** Calls receive with each message the host sends, until the returned function is called. */
  listen(receive: (data: unknown) => void): () => void;
}

/** The parent window. Only messages from it count, and the page posts only to it. The page's
 * sandbox gives it an opaque origin, so it posts to any origin. */
export function parentLink(): HostLink {
  return {
    post: (message) => window.parent.postMessage(message, "*"),
    listen: (receive) => {
      const onMessage = (event: MessageEvent) => {
        if (event.source === window.parent) receive(event.data);
      };
      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    },
  };
}

/** What the page does with the messages the host sends unasked. */
export interface HostHandlers {
  /** The user opened an item or blocker with this route. */
  open?(route: string): void;
  /** Files changed in the plugin's state folder; null when more changed than one message lists. */
  changed?(files: string[] | null): void;
  /** Prompting Time shows light or dark; without a handler, the page follows with applyTheme. */
  theme?(mode: ThemeMode): void;
}

export interface HostConnection {
  /** Tells the host the page listens; it then sends the theme and the route the user opened. */
  ready(): void;
  /** Runs one of the manifest's actions with args, confirmed first when the manifest says so.
   * Resolves with what it printed, or rejects with a CallError: the plugin's stderr when it refused,
   * else the host's message. */
  call(action: string, args?: readonly string[]): Promise<unknown>;
  /** Opens an https URL whose origin the manifest's page.open_urls lists. */
  openUrl(url: string): Promise<void>;
  /** Opens an image or PDF from a folder page.open_files lists; gives up after ANSWER_TIMEOUT_MS. */
  openFile(path: string): Promise<void>;
  /** Starts the plugin's start command; gives up after ANSWER_TIMEOUT_MS. */
  start(): Promise<void>;
  /** Stops listening, and rejects every request still waiting for its answer. */
  close(): void;
}

/** How long openFile and start wait for an answer: a Prompting Time from before open_file or start
 * drops the message without one. */
export const ANSWER_TIMEOUT_MS = 5000;

const CLOSED = "The page stopped listening to Prompting Time before the answer came.";

type Waiting = { resolve(json: unknown): void; reject(error: CallError): void; timer?: ReturnType<typeof setTimeout> };

/**
 * The page's side of page protocol 2 over link: each request takes the next id and settles with the
 * host's answer to it, in whatever order the answers come; messages that don't fit protocol 2, of a
 * type this version doesn't know, or answering no waiting request are dropped.
 */
export function connectHost(link: HostLink, on: HostHandlers = {}): HostConnection {
  const waiting = new Map<number, Waiting>();
  let lastId = 0;
  let closed = false;

  /** Posts the message build makes with the next id; with gaveUp, rejects with it after ANSWER_TIMEOUT_MS. */
  function ask(build: (id: number) => PageMessage, gaveUp?: string): Promise<unknown> {
    if (closed) return Promise.reject(new CallError(CLOSED));
    const id = ++lastId;
    return new Promise((resolve, reject) => {
      const entry: Waiting = { resolve, reject };
      if (gaveUp !== undefined)
        entry.timer = setTimeout(() => {
          waiting.delete(id);
          reject(new CallError(gaveUp));
        }, ANSWER_TIMEOUT_MS);
      waiting.set(id, entry);
      try {
        link.post(build(id));
      } catch (error) {
        // Such as a message the browser can't copy; the promise rejects with it.
        waiting.delete(id);
        clearTimeout(entry.timer);
        throw error;
      }
    });
  }

  const unanswered = (type: string) =>
    `Prompting Time did not answer ${type} in ${ANSWER_TIMEOUT_MS / 1000} s; a Prompting Time from before ${type} drops it without an answer.`;

  const stop = link.listen((data) => {
    const message = readHostMessage(data);
    if (!message) return;
    switch (message.type) {
      case "open":
        on.open?.(message.route);
        break;
      case "changed":
        on.changed?.(message.files);
        break;
      case "theme":
        if (on.theme) on.theme(message.mode);
        else applyTheme(message.mode);
        break;
      case "result":
      case "error": {
        const entry = message.reply_to === undefined ? undefined : waiting.get(message.reply_to);
        if (!entry) return;
        waiting.delete(message.reply_to!);
        clearTimeout(entry.timer);
        if (message.type === "result") entry.resolve(message.json);
        else {
          const { version, type, reply_to, message: text, ...failure } = message;
          entry.reject(new CallError(failure.stderr?.trim() || text, failure));
        }
      }
    }
  });

  return {
    ready: () => {
      if (!closed) link.post({ version: PROTOCOL_VERSION, type: "ready" });
    },
    call: (action, args = []) => ask((id) => ({ version: PROTOCOL_VERSION, type: "call", id, action, args: [...args] })),
    openUrl: async (url) => {
      await ask((id) => ({ version: PROTOCOL_VERSION, type: "open_url", id, url }));
    },
    openFile: async (path) => {
      await ask((id) => ({ version: PROTOCOL_VERSION, type: "open_file", id, path }), unanswered("open_file"));
    },
    start: async () => {
      await ask((id) => ({ version: PROTOCOL_VERSION, type: "start", id }), unanswered("start"));
    },
    close: () => {
      if (closed) return;
      closed = true;
      stop();
      for (const entry of waiting.values()) {
        clearTimeout(entry.timer);
        entry.reject(new CallError(CLOSED));
      }
      waiting.clear();
    },
  };
}
