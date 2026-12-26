// Invented data for the benchmarks: a big review's patch and a long agent chat, made the same way
// on each run from a seeded random number generator. Nothing here comes from a real project.
import type { ChatItem, ChatState } from "../src/chat";

/** A small seeded generator (mulberry32), so every run draws the same data. */
export function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T,>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  return { next, int, pick };
}

type Random = ReturnType<typeof random>;

const WORDS = ["widget", "order", "cache", "limit", "parse", "render", "queue", "token", "score", "batch", "user", "result", "stream", "window", "count", "index", "config", "store", "event", "handler"];
const name = (r: Random) => `${r.pick(WORDS)}${r.pick(WORDS).replace(/^./, (c) => c.toUpperCase())}`;

/** Lines of plausible code in one language. */
const LINE_MAKERS: Record<string, (r: Random, depth: number) => string[]> = {
  ts: (r, depth) => {
    const pad = "  ".repeat(depth);
    return r.pick([
      () => [`${pad}const ${name(r)} = await ${name(r)}(${name(r)}, { limit: ${r.int(1, 500)} });`],
      () => [`${pad}// ${r.pick(WORDS)} the ${r.pick(WORDS)} before the ${r.pick(WORDS)} changes`],
      () => [`${pad}if (${name(r)}.length > ${r.int(0, 99)}) return \`${r.pick(WORDS)} \${${name(r)}}\`;`],
      () => [`${pad}export function ${name(r)}(${name(r)}: string, ${name(r)}: number): boolean {`, `${pad}  return ${name(r)} === "${r.pick(WORDS)}";`, `${pad}}`],
      () => [`${pad}${name(r)}.set("${r.pick(WORDS)}", ${r.int(0, 9999)});`],
      () => [`${pad}interface ${name(r).replace(/^./, (c) => c.toUpperCase())} { id: string; ${name(r)}?: number }`],
    ])();
  },
  go: (r, depth) => {
    const pad = "\t".repeat(depth);
    return r.pick([
      () => [`${pad}${name(r)}, err := ${name(r)}(ctx, ${name(r)})`, `${pad}if err != nil {`, `${pad}\treturn fmt.Errorf("${r.pick(WORDS)}: %w", err)`, `${pad}}`],
      () => [`${pad}// ${name(r)} returns the ${r.pick(WORDS)} for one ${r.pick(WORDS)}.`],
      () => [`${pad}func (s *${name(r)}) ${name(r)}(id string) (int, error) {`, `${pad}\treturn len(id) + ${r.int(0, 9)}, nil`, `${pad}}`],
      () => [`${pad}${name(r)} := map[string]int{"${r.pick(WORDS)}": ${r.int(0, 999)}}`],
    ])();
  },
  py: (r, depth) => {
    const pad = "    ".repeat(depth);
    return r.pick([
      () => [`${pad}def ${name(r)}(${name(r)}, ${name(r)}=${r.int(0, 9)}):`, `${pad}    """${r.pick(WORDS)} the ${r.pick(WORDS)}."""`, `${pad}    return ${name(r)} * ${r.int(1, 9)}`],
      () => [`${pad}${name(r)} = [${name(r)} for ${name(r)} in range(${r.int(1, 99)})]`],
      () => [`${pad}# ${r.pick(WORDS)} ${r.pick(WORDS)} ${r.pick(WORDS)}`],
      () => [`${pad}raise ValueError(f"bad ${r.pick(WORDS)}: {${name(r)}!r}")`],
    ])();
  },
  rs: (r, depth) => {
    const pad = "    ".repeat(depth);
    return r.pick([
      () => [`${pad}let ${name(r).toLowerCase()} = ${name(r).toLowerCase()}.iter().map(|x| x * ${r.int(1, 9)}).collect::<Vec<_>>();`],
      () => [`${pad}/// ${r.pick(WORDS)} the ${r.pick(WORDS)}.`],
      () => [`${pad}pub fn ${name(r).toLowerCase()}(&self, id: &str) -> Result<usize> {`, `${pad}    Ok(id.len() + ${r.int(0, 9)})`, `${pad}}`],
      () => [`${pad}match ${name(r).toLowerCase()} { Some(v) => v, None => return Err(anyhow!("${r.pick(WORDS)}")) }`],
    ])();
  },
  css: (r) => [r.pick([`.${r.pick(WORDS)}-${r.pick(WORDS)} { margin: ${r.int(0, 24)}px; color: var(--${r.pick(WORDS)}); }`, `/* ${r.pick(WORDS)} */`])],
  json: (r, depth) => [`${"  ".repeat(depth + 1)}"${name(r)}": ${r.pick([`${r.int(0, 999)}`, `"${r.pick(WORDS)}"`, "true", "null"])},`],
};
const EXTENSIONS = ["ts", "ts", "ts", "ts", "go", "go", "go", "py", "rs", "css", "json"];

function code(r: Random, ext: string, count: number): string[] {
  const lines: string[] = [];
  while (lines.length < count) lines.push(...LINE_MAKERS[ext](r, r.int(0, 2)));
  return lines.slice(0, count);
}

/** A unified diff of `files` files and about `bytes` bytes, as `git diff` writes it. */
export function bigPatch(files = 200, bytes = files * 10_000, seed = 7): string {
  const r = random(seed);
  const perFile = bytes / files;
  const out: string[] = [];
  for (let index = 0; index < files; index += 1) {
    const ext = r.pick(EXTENSIONS);
    const path = `src/${r.pick(WORDS)}/${name(r)}_${index}.${ext}`;
    out.push(`diff --git a/${path} b/${path}`, `index ${r.int(1e6, 9e6).toString(16)}..${r.int(1e6, 9e6).toString(16)} 100644`, `--- a/${path}`, `+++ b/${path}`);
    let size = 0;
    let oldLine = r.int(1, 40);
    let newLine = oldLine;
    // Files vary: most are small, some are big, as in a real review.
    const target = perFile * (r.next() < 0.1 ? 4 : r.next() < 0.5 ? 0.5 : 1);
    // Some files are rewritten whole: one hunk that removes every old line and adds the new ones.
    if (r.next() < 0.1) {
      const removed = code(r, ext, Math.round(target / 80));
      const added = code(r, ext, Math.round(target / 80));
      out.push(`@@ -1,${removed.length} +1,${added.length} @@`, ...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`));
      continue;
    }
    while (size < target) {
      const before = code(r, ext, 3);
      const removed = code(r, ext, r.int(0, 12));
      const added = code(r, ext, r.int(1, 24));
      const after = code(r, ext, 3);
      const body = [...before.map((l) => ` ${l}`), ...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`), ...after.map((l) => ` ${l}`)];
      const oldCount = before.length + removed.length + after.length;
      const newCount = before.length + added.length + after.length;
      out.push(`@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`, ...body);
      size += body.reduce((sum, line) => sum + line.length + 1, 0);
      const gap = r.int(5, 60);
      oldLine += oldCount + gap;
      newLine += newCount + gap;
    }
  }
  return `${out.join("\n")}\n`;
}

/** A patch that adds one file of `lines` lines, as a review's biggest new file. */
export function newFilePatch(lines: number, ext = "ts", seed = 5): string {
  const r = random(seed);
  const path = `src/${r.pick(WORDS)}/${name(r)}.${ext}`;
  const added = code(r, ext, lines);
  return [`diff --git a/${path} b/${path}`, "new file mode 100644", `index 0000000..${r.int(1e6, 9e6).toString(16)}`, "--- /dev/null", `+++ b/${path}`, `@@ -0,0 +1,${added.length} @@`, ...added.map((l) => `+${l}`), ""].join("\n");
}

const PROSE = ["The tests pass now.", "I read the handler and the store it calls.", "This changes how the cache expires entries.", "Next I will run the full suite.", "The limit was off by one when the window was empty.", "Here is what I found in the logs."];

/** A long chat in eevee-chat's format 1: turns of a user message, steps, and a Markdown answer. */
export function longChat(count: number, seed = 11): ChatState {
  const r = random(seed);
  const items: ChatItem[] = [];
  let at = Date.UTC(2026, 0, 5, 9, 0, 0);
  let turn = 0;
  while (items.length < count) {
    turn += 1;
    at += 60_000;
    items.push({ kind: "user", id: `u${turn}`, text: `Please look at ${name(r)} in ${r.pick(WORDS)}.ts and fix the ${r.pick(WORDS)} bug.`, at });
    const steps = r.int(2, 9);
    for (let s = 0; s < steps; s += 1) {
      items.push({ kind: "step", id: `s${turn}-${s}`, tool: r.pick(["read", "edit", "search", "execute"] as const), title: `${r.pick(["Read", "Edit", "Search", "Run"])} ${r.pick(WORDS)}/${name(r)}.ts`, detail: r.next() < 0.3 ? `${r.int(1, 400)} lines` : null, status: r.next() < 0.05 ? "failed" : "completed", started_at: at + s * 1000 });
    }
    const paragraphs = Array.from({ length: r.int(1, 4) }, () => Array.from({ length: r.int(1, 4) }, () => r.pick(PROSE)).join(" "));
    const list = r.next() < 0.4 ? `\n\n${Array.from({ length: r.int(2, 5) }, () => `- \`${name(r)}\` now ${r.pick(["returns", "checks", "keeps", "drops"])} the ${r.pick(WORDS)}`).join("\n")}` : "";
    const fence = r.next() < 0.25 ? `\n\n\`\`\`ts\n${code(r, "ts", r.int(3, 12)).join("\n")}\n\`\`\`` : "";
    items.push({ kind: "assistant", id: `a${turn}`, text: `${paragraphs.join("\n\n")}${list}${fence}`, streaming: false });
    items.push({ kind: "ended", id: `e${turn}`, reason: "completed", error: null });
  }
  return { format: 1, id: "bench", status: "idle", items: items.slice(-count), queue: [], queue_held: false, context: null };
}
