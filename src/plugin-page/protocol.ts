// Page protocol 2: the messages between a Prompting Time plugin's page and Prompting Time, which a
// plugin's manifest names as `page.protocol: 2`. Both sides use this file: a page through
// connectHost, and Prompting Time's host, which checks each page message with readPageMessage and
// callArgsRefusal before it runs anything. Prompting Time hosts the page in a frame sandboxed to
// scripts only, so the page reaches nothing else. Every message is a JSON object with `version` 2,
// `type`, and only the fields its type lists; each side drops a message that does not fit, and one
// of a type it does not know, so Prompting Time can add types within protocol 2.
//
// Page to host:
//   ready                      The page listens. The host then sends `theme`, and the route the user opened.
//   call {id, action, args}    Runs one of the manifest's actions with args after its command. An action
//                              marked confirm runs only after the user confirms it in Prompting Time,
//                              which adds --print and --expect itself (confirmFlagsRefusal).
//   open_url {id, url}         Opens an https URL whose origin the manifest's page.open_urls lists (allowedUrl).
//   open_file {id, path}       Opens an image or PDF in a folder of the state folder that page.open_files lists.
//   start {id}                 Starts the page's own plugin's start command, as the user's Start does.
// Each of the last four is answered with `result` or `error`, with the message's id as reply_to.
// A call past MAX_CALL_ARGS or MAX_CALL_ARGS_LENGTH gets an `error` at once, and nothing runs. A call
// past MAX_CALLS_IN_FLIGHT waits, oldest first, until a running call ends; one past MAX_CALLS_QUEUED
// more gets an `error` naming both limits. A page that loads again starts over: its queued calls
// never run, and it hears no answer to a request its last load sent.
//
// Host to page:
//   result {reply_to, json}    What the action printed: JSON when it printed JSON, else the text; null
//                              for open_url, open_file, and start.
//   error {reply_to?, message, stage?, exit_code?, stderr?, truncated?}
//                              The request failed or was refused, or the user cancelled the confirmation.
//   open {route}               The route of an item or blocker the user opened.
//   changed {files}            The files that changed in the plugin's state folder, or null for "many".
//   theme {mode}               Whether Prompting Time shows light or dark, once the page is ready and on change.
import type { ThemeMode } from "../themeMode";

export const PROTOCOL_VERSION = 2;

/** The most arguments one call passes, and the most characters they hold together; a call past
 * either gets an `error` naming the limit (callArgsRefusal), and nothing runs. */
export const MAX_CALL_ARGS = 64;
export const MAX_CALL_ARGS_LENGTH = 64 * 1024;
/** The most calls of one page that run at once, each an action's process and its output in the
 * window; a call past it waits for one to end. */
export const MAX_CALLS_IN_FLIGHT = 16;
/** The most calls of one page that wait to run; a call past it gets an `error` naming both limits. */
export const MAX_CALLS_QUEUED = 64;

export type PageMessage =
  | { version: typeof PROTOCOL_VERSION; type: "ready" }
  | { version: typeof PROTOCOL_VERSION; type: "call"; id: number; action: string; args: string[] }
  | { version: typeof PROTOCOL_VERSION; type: "open_url"; id: number; url: string }
  | { version: typeof PROTOCOL_VERSION; type: "open_file"; id: number; path: string }
  | { version: typeof PROTOCOL_VERSION; type: "start"; id: number };

/** How far a failed call got: "cancelled" when the user cancelled the confirmation, "preview" when
 * a confirm action's `--print` failed, so there was nothing to confirm, and "run" when the action
 * failed when run for real. */
export type ActionStage = "cancelled" | "preview" | "run";

/**
 * What an `error` adds for a call that reached the plugin or the confirmation. `stage` is absent
 * when Prompting Time refused the call before then, as for an undeclared action. `exit_code` (null
 * on a signal) and `stderr` (untrimmed, at most its last MiB) are present when the plugin's command
 * ran and refused. `truncated` is true when the action succeeded but printed more than the 8 MiB
 * Prompting Time passes to a page, so the page got none of it rather than a cut-off part.
 */
export type ActionFailure = { stage?: ActionStage; exit_code?: number | null; stderr?: string; truncated?: true };

/** A failed request with what its `error` adds: connectHost's promises reject with one, its message
 * the plugin's reason from its stderr when it refused, else the host's message; a host throws one
 * to answer a call with an `error` that carries `failure`. */
export class CallError extends Error {
  constructor(
    message: string,
    readonly failure: ActionFailure = {},
  ) {
    super(message);
  }
}

export type HostUpdate =
  | { type: "result"; reply_to: number; json: unknown }
  | ({ type: "error"; reply_to?: number; message: string } & ActionFailure)
  | { type: "open"; route: string }
  | { type: "changed"; files: string[] | null }
  | { type: "theme"; mode: ThemeMode };

export type HostMessage = HostUpdate & { version: typeof PROTOCOL_VERSION };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** Whether message has every key of required, and no key outside required and optional. */
function hasKeys(message: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(message);
  return required.every((key) => keys.includes(key)) && keys.every((key) => required.includes(key) || optional.includes(key));
}

/** The host message in data, or null when it is not one: another version, an unknown type, or a
 * field missing, extra, or of the wrong kind. */
export function readHostMessage(data: unknown): HostMessage | null {
  if (!isRecord(data) || data.version !== PROTOCOL_VERSION) return null;
  const fits = (() => {
    switch (data.type) {
      case "result":
        return hasKeys(data, ["version", "type", "reply_to", "json"]) && Number.isSafeInteger(data.reply_to);
      case "error":
        return (
          hasKeys(data, ["version", "type", "message"], ["reply_to", "stage", "exit_code", "stderr", "truncated"]) &&
          typeof data.message === "string" &&
          (data.reply_to === undefined || Number.isSafeInteger(data.reply_to)) &&
          (data.stage === undefined || data.stage === "cancelled" || data.stage === "preview" || data.stage === "run") &&
          (data.exit_code === undefined || data.exit_code === null || Number.isSafeInteger(data.exit_code)) &&
          (data.stderr === undefined || typeof data.stderr === "string") &&
          (data.truncated === undefined || data.truncated === true)
        );
      case "open":
        return hasKeys(data, ["version", "type", "route"]) && typeof data.route === "string" && data.route.startsWith("/");
      case "changed":
        return hasKeys(data, ["version", "type", "files"]) && (data.files === null || isStrings(data.files));
      case "theme":
        return hasKeys(data, ["version", "type", "mode"]) && (data.mode === "light" || data.mode === "dark");
      default:
        return false;
    }
  })();
  return fits ? (data as HostMessage) : null;
}

const PAGE_FIELDS: Record<PageMessage["type"], readonly string[]> = {
  ready: ["version", "type"],
  call: ["version", "type", "id", "action", "args"],
  open_url: ["version", "type", "id", "url"],
  open_file: ["version", "type", "id", "path"],
  start: ["version", "type", "id"],
};

/** The page message in data, or null: the check Prompting Time runs before it runs anything, which
 * createFakeHost runs too. */
export function readPageMessage(data: unknown): PageMessage | null {
  if (!isRecord(data) || data.version !== PROTOCOL_VERSION || typeof data.type !== "string" || !Object.hasOwn(PAGE_FIELDS, data.type)) return null;
  if (!hasKeys(data, PAGE_FIELDS[data.type as PageMessage["type"]])) return null;
  if (data.type !== "ready" && !Number.isSafeInteger(data.id)) return null;
  if (data.type === "call" && !(typeof data.action === "string" && data.action !== "" && isStrings(data.args))) return null;
  if (data.type === "open_url" && typeof data.url !== "string") return null;
  if (data.type === "open_file" && typeof data.path !== "string") return null;
  return data as unknown as PageMessage;
}

/** Why Prompting Time runs no call with these arguments, naming the limit they pass, or null when
 * they fit: at most MAX_CALL_ARGS arguments of at most MAX_CALL_ARGS_LENGTH characters together. */
export function callArgsRefusal(args: readonly string[]): string | null {
  if (args.length > MAX_CALL_ARGS) {
    return `Prompting Time passes at most ${MAX_CALL_ARGS} arguments to one call, and this call has ${args.length}; nothing ran. Split it into calls of ${MAX_CALL_ARGS} or fewer.`;
  }
  const length = args.reduce((total, arg) => total + arg.length, 0);
  if (length > MAX_CALL_ARGS_LENGTH) {
    return `Prompting Time passes at most ${MAX_CALL_ARGS_LENGTH} characters of arguments to one call, and this call's arguments hold ${length}; nothing ran.`;
  }
  return null;
}

/** The flags with which Prompting Time previews a confirm action and then runs what the user confirmed. */
const CONFIRM_FLAGS = ["--print", "--expect"];

/**
 * Why a host runs no confirm action with these arguments, or null when they hold neither --print
 * nor --expect, alone or with `=`. Prompting Time adds those itself, so a page can't run a confirm
 * action unconfirmed; refusing before the confirmation opens spares the user a dialog that could
 * only end in an error.
 */
export function confirmFlagsRefusal(action: string, args: readonly string[]): string | null {
  return args.some((arg) => CONFIRM_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`)))
    ? `${action} asks to confirm first, so Prompting Time adds ${CONFIRM_FLAGS.join(" and ")} itself.`
    : null;
}

/**
 * The URL to open for a page's open_url: `text` as an https URL whose origin `plugin.openUrls` (the
 * manifest's `page.open_urls`) lists exactly, normalized as `URL.href`. Throws an Error with the
 * refusal, naming `plugin.title`, for anything else: `https://github.com` allows
 * `https://github.com/org/repo/pull/7` and not `https://gist.github.com/…` or `http://github.com/…`.
 * Prompting Time's host and createFakeHost both check with it.
 */
export function allowedUrl(text: string, plugin: { title: string; openUrls: readonly string[] }): string {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`Prompting Time opens only a full https URL, and ${JSON.stringify(text.slice(0, 200))} is not a URL.`);
  }
  if (url.protocol !== "https:") throw new Error(`Prompting Time opens only https URLs, not ${url.protocol} ones.`);
  if (!plugin.openUrls.includes(url.origin)) throw new Error(`${plugin.title}'s manifest does not list ${url.origin} in page.open_urls, so Prompting Time did not open it.`);
  return url.href;
}
