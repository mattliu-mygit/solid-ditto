import { type Accessor, untrack } from "solid-js";

/**
 * A row's item for a consumer's `(item) => JSX` in a `<For>` keyed by id: an object whose every read
 * goes to the row's latest item. When the page reads its data again and gets a new object with the
 * same id, the row stays, and JSX that reads `item.path` shows the new value. A read outside JSX is
 * a snapshot. Arrays and plain values pass through as they are, since the key already names them.
 * The stand-in is not the caller's object, so compare items by id, not by `===`.
 */
export function latest<T>(item: Accessor<T>): T {
  const first = untrack(item);
  if (typeof first !== "object" || first === null || Array.isArray(first)) return first;
  const now = () => item() as object;
  return new Proxy({} as object, {
    get: (_, key) => Reflect.get(now(), key),
    has: (_, key) => Reflect.has(now(), key),
    ownKeys: () => Reflect.ownKeys(now()),
    getOwnPropertyDescriptor: (_, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(now(), key);
      // The empty target has no properties, so a proxy may only report configurable ones.
      return descriptor && { ...descriptor, configurable: true };
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(now()),
    set: () => false,
    deleteProperty: () => false,
    defineProperty: () => false,
  }) as T;
}
