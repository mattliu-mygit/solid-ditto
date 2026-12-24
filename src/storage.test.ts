import { afterEach, describe, expect, it, vi } from "vitest";
import { readStorage, writeStorage } from "./storage";

afterEach(() => vi.unstubAllGlobals());

describe("readStorage and writeStorage", () => {
  it("keep, read, and remove an item in localStorage", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
      removeItem: (key: string) => void saved.delete(key),
    });
    expect(readStorage("width")).toBeNull();
    writeStorage("width", "416");
    expect(readStorage("width")).toBe("416");
    writeStorage("width", null);
    expect(saved.has("width")).toBe(false);
  });

  it("read nothing and keep nothing where localStorage throws, as on an opaque origin, or is full", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
      removeItem: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
    expect(readStorage("width")).toBeNull();
    expect(() => writeStorage("width", "416")).not.toThrow();
    expect(() => writeStorage("width", null)).not.toThrow();
  });
});
