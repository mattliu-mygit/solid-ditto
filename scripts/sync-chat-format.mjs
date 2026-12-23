// Copies eevee-chat's chat format types into src/chat/agentChat.gen.ts, as they are at the commit an
// eevee checkout has checked out (not its uncommitted changes), under a header that names the commit
// and the SHA-256 of the copied text. src/chat/AgentChat.test.tsx fails when the header is missing
// or the text below it no longer matches its SHA-256, as after an edit by hand.
// Usage: node scripts/sync-chat-format.mjs <eevee checkout>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const SOURCE = "crates/eevee-chat/bindings/chat-format.ts";
const checkout = process.argv[2];
if (!checkout) {
  console.error("usage: node scripts/sync-chat-format.mjs <eevee checkout>");
  process.exit(2);
}
const git = (...args) => execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8" });
const commit = git("rev-parse", "HEAD").trim();
const text = git("show", `${commit}:${SOURCE}`);
const sha256 = createHash("sha256").update(text).digest("hex");
const header = [
  `// Copied from eevee's ${SOURCE} at commit ${commit}`,
  "// (github.com/mattliu-mygit/rust-eevee) by scripts/sync-chat-format.mjs; don't edit.",
  `// SHA-256 of the copied text below: ${sha256}`,
  "",
].join("\n");
writeFileSync(new URL("../src/chat/agentChat.gen.ts", import.meta.url), header + text);
console.log(`src/chat/agentChat.gen.ts: ${SOURCE} at ${commit}`);
