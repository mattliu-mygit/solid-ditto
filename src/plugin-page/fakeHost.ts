import type { HostLink } from "./host";
import { CallError, callArgsRefusal, PROTOCOL_VERSION, readPageMessage, type HostUpdate, type PageMessage } from "./protocol";

export interface FakeHostOptions {
  /** The manifest's actions and what each prints for args. Throw a CallError to refuse as the
   * plugin does, such as `new CallError(reason, { stage: "run", exit_code: 1, stderr: reason })`. */
  actions: Record<string, (args: string[]) => unknown>;
  /** Prompting Time's confirmation of a confirm action; without it, every confirmation is cancelled. */
  confirm?: (action: string, args: string[]) => boolean | Promise<boolean>;
  /** The actions the manifest marks `confirm: true`. */
  confirmActions?: readonly string[];
  /** The route the host opens once the page is ready, as when the user opened a row. */
  openOnReady?: string;
}

export type FakeHost = HostLink & {
  /** Sends the page a message, such as `{ type: "changed", files: null }` or `{ type: "theme", mode: "dark" }`. */
  send(update: HostUpdate): void;
  /** Every message the page sent that fits protocol 2, `ready` included, in order. */
  readonly calls: PageMessage[];
};

/** The flags Prompting Time adds to a confirm action itself, and refuses from a page. */
const CONFIRM_FLAGS = ["--print", "--expect"];

/**
 * A stand-in for Prompting Time, for a page's tests and dev server: pass it to connectHost in place
 * of parentLink(). It drops what readPageMessage drops, refuses a call past the argument limits, an
 * action options.actions doesn't declare, and a confirm action whose arguments hold --print or
 * --expect, as Prompting Time does, and asks options.confirm before running a confirm action.
 * open_url, open_file, and start are answered with `result` null, as when Prompting Time did them.
 * Messages are copied as postMessage copies them, so a page can't share objects with its host.
 */
export function createFakeHost(options: FakeHostOptions): FakeHost {
  const listeners = new Set<(data: unknown) => void>();
  const calls: PageMessage[] = [];

  function send(update: HostUpdate) {
    const message = structuredClone({ ...update, version: PROTOCOL_VERSION });
    for (const receive of [...listeners]) receive(message);
  }

  async function run(action: string, args: string[]): Promise<unknown> {
    if (!Object.hasOwn(options.actions, action)) throw new Error(`The plugin declares no ${action} action.`);
    if (options.confirmActions?.includes(action)) {
      if (args.some((arg) => CONFIRM_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`)))) {
        throw new Error(`${action} asks to confirm first, so Prompting Time adds ${CONFIRM_FLAGS.join(" and ")} itself.`);
      }
      if (!(await options.confirm?.(action, args))) throw new CallError("Nothing ran: the confirmation was cancelled.", { stage: "cancelled" });
    }
    return options.actions[action](args);
  }

  function answer(id: number, outcome: Promise<unknown>) {
    outcome.then(
      (json) => send({ type: "result", reply_to: id, json }),
      (error) => send({ type: "error", reply_to: id, message: error instanceof Error ? error.message : String(error), ...(error instanceof CallError ? error.failure : {}) }),
    );
  }

  function receive(data: unknown) {
    const message = readPageMessage(structuredClone(data));
    if (!message) return;
    calls.push(message);
    if (message.type === "ready") {
      if (options.openOnReady !== undefined) send({ type: "open", route: options.openOnReady });
    } else if (message.type === "call") {
      const refusal = callArgsRefusal(message.args);
      if (refusal) send({ type: "error", reply_to: message.id, message: refusal });
      else answer(message.id, run(message.action, message.args));
    } else {
      answer(message.id, Promise.resolve(null));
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
