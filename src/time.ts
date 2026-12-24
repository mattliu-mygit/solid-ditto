import { createEffect, createMemo, createSignal } from "solid-js";

/** A time a prop gives, as an ISO string, milliseconds since 1970, or a Date. */
export type TimeInput = string | number | Date;

/** Milliseconds since 1970 for a time prop; undefined when it is missing or unreadable. */
export function toMillis(time: TimeInput | null | undefined): number | undefined {
  if (time === undefined || time === null) return undefined;
  const ms = time instanceof Date ? time.getTime() : typeof time === "number" ? time : Date.parse(time);
  return Number.isNaN(ms) ? undefined : ms;
}

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

/**
 * A time in the reader's time zone and locale, such as "Dec 18, 2026, 1:40 PM": for a time in a
 * list or a log. An unreadable string comes back as it is; any other unreadable time as "".
 */
export function formatLocalTime(time: TimeInput): string {
  const ms = toMillis(time);
  if (ms === undefined) return typeof time === "string" ? time : "";
  return new Date(ms).toLocaleString(undefined, DATE_TIME);
}

/** "12 s", or "3 min 5 s" from a minute on. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/**
 * The milliseconds since `start` while `active`, updated once a second; undefined when there is no
 * start or it isn't active. The interval runs only while something reads the result and it is active.
 */
export function createElapsed(start: () => number | undefined, active: () => boolean) {
  const [now, setNow] = createSignal(Date.now());
  const running = createMemo(() => (active() ? start() : undefined));
  createEffect(running, (from) => {
    if (from === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  });
  return () => {
    const from = running();
    return from === undefined ? undefined : now() - from;
  };
}

/** Whether the page runs on an Apple platform, where the send shortcut reads ⌘↵. jsdom reports no platform; it counts as Apple. */
export function isApple(): boolean {
  const platform = typeof navigator === "undefined" ? "" : navigator.platform;
  return platform === "" || /Mac|iPhone|iPad|iPod/.test(platform);
}

/**
 * How long before `now` a time was, short enough for a narrow list: "now" under a minute, then
 * "5 min", "3 h", and "2 d" under a week; older, the date, such as "Mar 3".
 */
export function formatAgo(ms: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))} d`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
