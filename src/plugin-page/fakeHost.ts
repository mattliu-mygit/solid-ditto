import type { ThemeMode } from "../themeMode";
import type { HostLink } from "./host";
import { CallError, callArgsRefusal, confirmFlagsRefusal, PROTOCOL_VERSION, readPageMessage, type HostUpdate, type PageMessage } from "./protocol";

export interface FakeHostOptions {
  /** The manifest's actions and what each prints for args. Throw a CallError to refuse as the
   * plugin does, such as `new CallError(reason, { stage: "run", exit_code: 1, stderr: reason })`. */
  actions: Record<string, (args: string[]) => unknown>;
  /** The actions the manifest marks `confirm: true`. */
  confirmActions?: readonly string[];
  /** What a confirm action's `--print` prints for args, which Prompting Time's confirmation shows.
   * Throw to refuse as `--print` does: the page hears the error with stage "preview", and a
   * CallError's exit_code and stderr. Without it, `--print` prints nothing and passes. */
  preview?: (action: string, args: string[]) => unknown;
  /** Prompting Time's confirmation of a confirm action, given what preview printed; without it,
   * every confirmation is cancelled. */
  confirm?: (action: string, args: string[], printed: unknown) => boolean | Promise<boolean>;
  /** The plugin's title, which Prompting Time's refusals name; "The plugin" without it. */
  title?: string;
  /** Light or dark, which the host sends once the page is ready, before openOnReady. */
  theme?: ThemeMode;
  /** The route the host opens once the page is ready, as when the user opened a row. */
  openOnReady?: string;
  /** The origins the manifest's page.open_urls lists, such as "https://github.com": the host opens
   * only an https URL of one of them, as Prompting Time does, and none without them. */
  openUrls?: readonly string[];
  /** The folders the manifest's page.open_files names, as absolute paths in the state folder: the
   * host opens only an image or PDF inside one of them, as Prompting Time does, and none without them. */
  openFiles?: readonly string[];
  /** Opens a URL the host allows, as Prompting Time hands it to the browser. The host answers once
   * it returns or its promise settles, so a promise that never settles leaves the page waiting.
   * Without it, the host answers at once. */
  openUrl?: (url: string) => void | Promise<void>;
  /** Opens a file the host allows, as Prompting Time hands it to the Mac's default app; answered as
   * openUrl is. */
  openFile?: (path: string) => void | Promise<void>;
  /** Starts the plugin's start command, as the user's Start does; throw to refuse with why, such as
   * "Prompting Time did not start Rotom: Missing gh.". Answered as openUrl is. */
  start?: () => void | Promise<void>;
}

export type FakeHost = HostLink & {
  /** Sends the page a message, such as `{ type: "changed", files: null }` or `{ type: "theme", mode: "dark" }`. */
  send(update: HostUpdate): void;
  /** Every message the page sent that fits protocol 2, `ready` included, in order. */
  readonly calls: PageMessage[];
};

/** The file types Prompting Time opens for a page (OPENABLE_EXTENSIONS in its plugins/page.rs). */
const OPENABLE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "heic", "tif", "tiff", "bmp", "pdf"];

/** text as an https URL whose origin is one of origins, or the refusal in Prompting Time's words. */
function allowedUrl(text: string, origins: readonly string[], title: string): string {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`Prompting Time opens only a full https URL, and ${JSON.stringify(text.slice(0, 200))} is not a URL.`);
  }
  if (url.protocol !== "https:") throw new Error(`Prompting Time opens only https URLs, not ${url.protocol} ones.`);
  if (!origins.includes(url.origin)) throw new Error(`${title}'s manifest does not list ${url.origin} in page.open_urls, so Prompting Time did not open it.`);
  return url.href;
}

/** Why Prompting Time opens no file at path for a page whose manifest names folders, in its words,
 * or null when it opens it. The fake has no files, so it resolves `.` and `..` but no symlinks. */
function fileRefusal(path: string, folders: readonly string[], title: string): string | null {
  if (folders.length === 0) return `${title}'s manifest lists no folder in page.open_files, so Prompting Time opens no file for its page.`;
  if (!path.startsWith("/")) return `Prompting Time opens a file only by its absolute path, and ${path} is not one.`;
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "" && part !== ".") parts.push(part);
  }
  const file = `/${parts.join("/")}`;
  if (!folders.some((folder) => file.startsWith(`${folder.replace(/\/+$/, "")}/`)))
    return `${path} is outside the folders ${title}'s manifest lists in page.open_files, so Prompting Time did not open it.`;
  const extension = /\.([^./]+)$/.exec(file)?.[1].toLowerCase();
  if (!extension || !OPENABLE_EXTENSIONS.includes(extension)) return `Prompting Time opens only images and PDFs (${OPENABLE_EXTENSIONS.join(", ")}), and ${file} is not one.`;
  return null;
}

/**
 * A stand-in for Prompting Time, for a page's tests and dev server: pass it to connectHost in place
 * of parentLink(). It drops what readPageMessage drops, refuses a call past the argument limits, an
 * action options.actions doesn't declare, and a confirm action whose arguments hold --print or
 * --expect, as Prompting Time does. A confirm action runs options.preview as `--print`, then asks
 * options.confirm, then runs. open_url, open_file, and start are answered with `result` null, as when
 * Prompting Time did them, or with its refusal of a URL or file the manifest doesn't allow.
 * Messages are copied as postMessage copies them, so a page can't share objects with its host.
 */
export function createFakeHost(options: FakeHostOptions): FakeHost {
  const listeners = new Set<(data: unknown) => void>();
  const calls: PageMessage[] = [];
  const title = options.title ?? "The plugin";

  function send(update: HostUpdate) {
    const message = structuredClone({ ...update, version: PROTOCOL_VERSION });
    for (const receive of [...listeners]) receive(message);
  }

  async function confirmed(action: string, args: string[]): Promise<void> {
    const refusal = confirmFlagsRefusal(action, args);
    if (refusal) throw new Error(refusal);
    let printed: unknown;
    try {
      printed = await options.preview?.(action, args);
    } catch (error) {
      const failure = error instanceof CallError ? error.failure : {};
      throw new CallError(error instanceof Error ? error.message : String(error), { ...failure, stage: "preview" });
    }
    if (!(await options.confirm?.(action, args, printed))) throw new CallError("Nothing ran: the confirmation was cancelled.", { stage: "cancelled" });
  }

  async function run(action: string, args: string[]): Promise<unknown> {
    if (!Object.hasOwn(options.actions, action)) throw new Error(`${title} declares no ${action} action.`);
    if (options.confirmActions?.includes(action)) await confirmed(action, args);
    return options.actions[action](args);
  }

  async function openUrl(text: string): Promise<null> {
    // Checked before the call: `options.openUrl?.(…)` would skip the check without a handler.
    const url = allowedUrl(text, options.openUrls ?? [], title);
    await options.openUrl?.(url);
    return null;
  }

  async function openFile(path: string): Promise<null> {
    const refusal = fileRefusal(path, options.openFiles ?? [], title);
    if (refusal) throw new Error(refusal);
    await options.openFile?.(path);
    return null;
  }

  function answer(id: number, outcome: () => Promise<unknown>) {
    outcome().then(
      (json) => send({ type: "result", reply_to: id, json }),
      (error) => send({ type: "error", reply_to: id, message: error instanceof Error ? error.message : String(error), ...(error instanceof CallError ? error.failure : {}) }),
    );
  }

  function receive(data: unknown) {
    const message = readPageMessage(structuredClone(data));
    if (!message) return;
    calls.push(message);
    switch (message.type) {
      case "ready":
        if (options.theme !== undefined) send({ type: "theme", mode: options.theme });
        if (options.openOnReady !== undefined) send({ type: "open", route: options.openOnReady });
        break;
      case "call": {
        const refusal = callArgsRefusal(message.args);
        if (refusal) send({ type: "error", reply_to: message.id, message: refusal });
        else answer(message.id, () => run(message.action, message.args));
        break;
      }
      case "open_url":
        answer(message.id, () => openUrl(message.url));
        break;
      case "open_file":
        answer(message.id, () => openFile(message.path));
        break;
      case "start":
        answer(message.id, async () => {
          await options.start?.();
          return null;
        });
    }
  }

  return {
    calls,
    send,
    post: receive,
    listen(listener) {
      const entry = (data: unknown) => listener(data);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
  };
}
