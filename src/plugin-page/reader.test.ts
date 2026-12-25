import { describe, expect, it, vi } from "vitest";
import { createReader } from "./reader";

/** A connection whose calls the test answers one at a time, in order. */
function stubConnection() {
  const calls: { action: string; args: readonly string[]; resolve(value: unknown): void; reject(error: unknown): void }[] = [];
  const call = vi.fn((action: string, args: readonly string[] = []) => new Promise((resolve, reject) => calls.push({ action, args, resolve, reject })));
  return { connection: { call }, calls };
}

/** Lets the reader's promise callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createReader", () => {
  it("shares a read in flight, then reads once more for every ask made while it ran", async () => {
    const { connection, calls } = stubConnection();
    const reader = createReader(connection);
    const first = reader.read("status", ["--json"]);
    await settle();
    // Ten changed notices while the first read runs.
    const later = Array.from({ length: 10 }, () => reader.read("status", ["--json"]));
    await settle();
    expect(calls).toHaveLength(1);
    calls[0]!.resolve("old");
    expect(await first).toBe("old");
    await settle();
    expect(calls).toHaveLength(2);
    calls[1]!.resolve("new");
    expect(await Promise.all(later)).toEqual(Array(10).fill("new"));
    // Nothing runs now, so the next ask reads at once.
    void reader.read("status", ["--json"]);
    await settle();
    expect(calls).toHaveLength(3);
  });

  it("keeps reads of other actions or arguments apart", async () => {
    const { connection, calls } = stubConnection();
    const reader = createReader(connection);
    void reader.read("status");
    void reader.read("status", ["--all"]);
    void reader.read("list");
    await settle();
    expect(calls.map((call) => [call.action, call.args])).toEqual([["status", []], ["status", ["--all"]], ["list", []]]);
  });

  it("reads again after a read that failed, and hands the failure only to its own asks", async () => {
    const { connection, calls } = stubConnection();
    const reader = createReader(connection);
    const first = reader.read("status");
    await settle();
    const second = reader.read("status");
    calls[0]!.reject(new Error("offline"));
    await expect(first).rejects.toThrow("offline");
    await settle();
    calls[1]!.resolve("back");
    expect(await second).toBe("back");
  });

  it("turns a call that throws into a rejected read", async () => {
    const reader = createReader({
      call: () => {
        throw new Error("not connected");
      },
    });
    await expect(reader.read("status")).rejects.toThrow("not connected");
  });
});
