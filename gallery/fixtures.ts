// Invented data for the gallery: a review of a cache config change, and an agent chat about disk space.
import type { AgentChoices, ChatItem, ChatState, ChatSummary, ContextTokens } from "../src/chat";

export const QUOTE = "const DefaultTTL = 18 * time.Minute";

export const ANSWER = `It matches the upstream proxy's eviction window. \`DefaultTTL\` was 15 minutes until the proxy moved to 20; 18 keeps entries a little under the proxy's window so a stale entry never outlives it.

\`\`\`go
const DefaultTTL = 18 * time.Minute // under the proxy's 20-minute window
\`\`\`

Nothing else in the PR depends on the exact value.`;

export const TOOL_STEPS = [
  "Reading diff.patch",
  "Searching for DefaultTTL",
  "Reading internal/cacheconfig/config.go",
  "Reading internal/server/cache.go",
  "Searching for cacheconfig.Load",
];

export const STREAM = `Three places read it. \`cache.New\` takes it as the default when a route sets no TTL. \`server.Start\` logs it once at startup. The test helper \`newTestCache\` copies it into every fixture, so tests follow the default without saying so.

None of them read it before \`init\` runs.`;

export const CODEX_STREAM = `\`uploadWithRetry\` reads \`maxAttempts\` from the request options, and \`createUploader\` passes \`{}\` when the caller sets none, so \`maxAttempts\` is \`undefined\` and the loop's \`attempt < maxAttempts\` is false after the first try.

The fix is a default of 3 in \`createUploader\`. I'll run the upload tests once you allow it.`;

// AgentChat's states, in eevee-chat's format 1.

const ASKED: ChatItem = { kind: "user", id: "u1", text: "What takes the most space in my home folder?", at: Date.now() - 90_000 };
const FOUND = "`~/Library/Caches` holds 14 GB and `~/.npm` 6 GB. Both refill on their own, so clearing them loses nothing but time.";
const QUEUED = [
  { id: "m1", text: "Then check ~/Downloads for installers" },
  { id: "m2", text: "Sum it up in one table" },
];
const DU: ChatItem = {
  kind: "approval",
  id: "p1",
  title: "Run du -sh ~/Library/Caches",
  detail: "du -sh /Users/me/Library/Caches",
  options: [
    { option_id: "reject", label: "Deny", kind: "reject_once" },
    { option_id: "always", label: "Always allow du", kind: "allow_always" },
    { option_id: "allow", label: "Allow once", kind: "allow_once" },
  ],
  status: "waiting",
  answer: null,
};
const chat = (more: Partial<ChatState>): ChatState => ({ format: 1, id: "c1", status: "idle", items: [], queue: [], queue_held: false, context: null, ...more });

export const AGENT_STATES: { title: string; name: string; state: ChatState; slot?: boolean }[] = [
  {
    title: "Running, its tool steps, one message queued",
    name: "Running chat",
    state: chat({
      status: "running",
      items: [
        ASKED,
        { kind: "step", id: "s0", tool: "other", title: "mcp__trubbish__free_space", detail: null, status: "completed", started_at: Date.now() - 90_000 },
        { kind: "step", id: "s1", tool: "search", title: "List the largest folders in ~", detail: "du -d 1 -h ~", status: "completed", started_at: Date.now() - 80_000 },
        { kind: "step", id: "s2", tool: "read", title: "Read ~/.npmrc", detail: null, status: "failed", started_at: Date.now() - 70_000 },
        { kind: "step", id: "s3", tool: "execute", title: "Measure ~/Library/Caches", detail: "du -sh ~/Library/Caches", status: "running", started_at: Date.now() - 12_000 },
        { kind: "assistant", id: "a1", text: FOUND.slice(0, 70), streaming: true },
      ],
      queue: QUEUED.slice(0, 1),
    }),
  },
  {
    title: "Needs you: an approval and a question",
    name: "Chat that needs you",
    state: chat({
      status: "needs_you",
      items: [
        ASKED,
        DU,
        {
          kind: "question",
          id: "q1",
          questions: [
            { id: "scope", question: "Which folders may I read?", options: [{ option_id: "home", label: "All of ~" }, { option_id: "library", label: "Only ~/Library" }], multiple: false },
            { id: "keep", question: "Anything I should never suggest deleting?", options: [], multiple: false },
          ],
          status: "waiting",
          answers: [],
        },
      ],
    }),
  },
  {
    title: "Stopped, a step left running, the queue held",
    name: "Stopped chat",
    state: chat({
      items: [
        ASKED,
        { kind: "assistant", id: "a1", text: FOUND.slice(0, 70), streaming: false },
        { kind: "step", id: "s1", tool: "execute", title: "Measure ~/.npm", detail: "du -sh ~/.npm", status: "running", started_at: Date.now() - 30_000 },
        { kind: "note", id: "n1", text: "The plugin stopped during this turn, so it stopped." },
        { kind: "ended", id: "e1", reason: "interrupted", error: null },
      ],
      queue: QUEUED,
      queue_held: true,
    }),
  },
  {
    title: "Failed, after an answered approval and a proposal without a slot",
    name: "Failed chat",
    state: chat({
      items: [
        ASKED,
        { ...DU, status: "answered", answer: "allow" },
        { kind: "proposal", id: "r1", title: "Clear ~/.npm", body: "6 GB of package tarballs; npm downloads them again when a project needs them.", target: "npm-cache" },
        { kind: "ended", id: "e1", reason: "failed", error: "the agent exited with status 1." },
      ],
    }),
  },
  {
    title: "A proposal through the plugin's slot",
    name: "Chat with a proposal",
    slot: true,
    state: chat({
      items: [
        ASKED,
        { kind: "assistant", id: "a1", text: FOUND, streaming: false },
        { kind: "proposal", id: "r1", title: "Add 2 folders to the selection", body: "~/Library/Caches and ~/.npm: 20 GB that refill on their own.", target: "selection" },
        { kind: "ended", id: "e1", reason: "completed", error: null },
      ],
    }),
  },
  { title: "Format 2, which this page doesn't read", name: "Newer chat", state: { ...chat({ items: [ASKED] }), format: 2 } },
];

// AgentPicker's AIs and the models each offers, as eevee-chat lists them.

export const PICKER_AIS = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "devin", label: "Devin" },
] as const;

const EFFORTS = ["low", "medium", "high"];
const word = (effort: string) => effort.charAt(0).toUpperCase() + effort.slice(1);

/**
 * The families `devin models list` lists, in its order, each with its window and its variants' ids
 * (Fusion's first 4 of its 200), as eevee-chat reads them: the effort an id ends in, before a
 * `-fast` or `-priority` that makes it fast, and before Fusion's `-sidekick-` part.
 */
const DEVIN_FAMILIES: [label: string, id: string, window: number | null, models: string][] = [
  ["SWE-2", "swe-2", 262000, "swe-2-high swe-2-medium swe-2-max"],
  ["Claude Opus 5.5", "claude-opus-5.5", 1000000, "claude-opus-5-5-medium claude-opus-5-5-low claude-opus-5-5-high claude-opus-5-5-xhigh claude-opus-5-5-max claude-opus-5-5-low-fast claude-opus-5-5-medium-fast claude-opus-5-5-high-fast claude-opus-5-5-xhigh-fast claude-opus-5-5-max-fast"],
  ["GPT-6 Astra", "gpt-6-astra", 1000000, "gpt-6-astra-medium gpt-6-astra-low gpt-6-astra-high gpt-6-astra-xhigh gpt-6-astra-max gpt-6-astra-low-priority gpt-6-astra-medium-priority gpt-6-astra-high-priority gpt-6-astra-xhigh-priority gpt-6-astra-max-priority"],
  ["GPT-6 Sol", "gpt-6-sol", 1000000, "gpt-6-sol-medium gpt-6-sol-none gpt-6-sol-low gpt-6-sol-high gpt-6-sol-xhigh gpt-6-sol-max gpt-6-sol-none-priority gpt-6-sol-low-priority gpt-6-sol-medium-priority gpt-6-sol-high-priority gpt-6-sol-xhigh-priority gpt-6-sol-max-priority"],
  ["GPT-6 Luna", "gpt-6-luna", 1000000, "gpt-6-luna-medium gpt-6-luna-none gpt-6-luna-low gpt-6-luna-high gpt-6-luna-xhigh gpt-6-luna-max gpt-6-luna-none-priority gpt-6-luna-low-priority gpt-6-luna-medium-priority gpt-6-luna-high-priority gpt-6-luna-xhigh-priority gpt-6-luna-max-priority"],
  ["Claude Sonnet 5.5", "claude-sonnet-5.5", 1000000, "claude-sonnet-5-5-medium claude-sonnet-5-5-low claude-sonnet-5-5-high claude-sonnet-5-5-xhigh claude-sonnet-5-5-max"],
  ["Gemini 3.8 Flash", "gemini-3.8-flash", 1048576, "gemini-3-8-flash-medium gemini-3-8-flash-low gemini-3-8-flash-high"],
  ["Claude Opus 4.7", "claude-opus-4.7", 1000000, "claude-opus-4-7-medium claude-opus-4-7-low claude-opus-4-7-high claude-opus-4-7-xhigh claude-opus-4-7-max"],
  ["Claude Opus 4.8", "claude-opus-4.8", 1000000, "claude-opus-4-8-medium claude-opus-4-8-low claude-opus-4-8-high claude-opus-4-8-xhigh claude-opus-4-8-max"],
  ["Claude Opus 5", "claude-opus-5", 1000000, "claude-opus-5-medium claude-opus-5-low claude-opus-5-high claude-opus-5-xhigh claude-opus-5-max claude-opus-5-low-fast claude-opus-5-medium-fast claude-opus-5-high-fast claude-opus-5-xhigh-fast claude-opus-5-max-fast"],
  ["Claude Fable 5", "claude-fable-5", 1000000, "claude-5-fable-low claude-5-fable-medium claude-5-fable-high claude-5-fable-xhigh claude-5-fable-max"],
  ["Claude Fable 5.1", "claude-fable-5.1", 1000000, "claude-fable-5-1-low claude-fable-5-1-medium claude-fable-5-1-high claude-fable-5-1-xhigh claude-fable-5-1-max"],
  ["Claude Sonnet 5", "claude-sonnet-5", 1000000, "claude-sonnet-5-low claude-sonnet-5-medium claude-sonnet-5-high claude-sonnet-5-xhigh claude-sonnet-5-max"],
  ["Gemini 3.5 Flash", "gemini-3.5-flash", 1048576, "gemini-3-5-flash-minimal gemini-3-5-flash-low gemini-3-5-flash-medium gemini-3-5-flash-high"],
  ["Gemini 3.6 Flash", "gemini-3.6-flash", 1048576, "gemini-3-6-flash-minimal gemini-3-6-flash-low gemini-3-6-flash-medium gemini-3-6-flash-high"],
  ["Gemini 3.7 Flash", "gemini-3.7-flash", 1048576, "gemini-3-7-flash-low gemini-3-7-flash-medium gemini-3-7-flash-high"],
  ["GPT-5.6 Sol", "gpt-5.6-sol", 1000000, "gpt-5-6-sol-none gpt-5-6-sol-low gpt-5-6-sol-medium gpt-5-6-sol-high gpt-5-6-sol-xhigh gpt-5-6-sol-max gpt-5-6-sol-none-priority gpt-5-6-sol-low-priority gpt-5-6-sol-medium-priority gpt-5-6-sol-high-priority gpt-5-6-sol-xhigh-priority gpt-5-6-sol-max-priority"],
  ["GPT-5.6 Terra", "gpt-5.6-terra", 1000000, "gpt-5-6-terra-none gpt-5-6-terra-low gpt-5-6-terra-medium gpt-5-6-terra-high gpt-5-6-terra-xhigh gpt-5-6-terra-max gpt-5-6-terra-none-priority gpt-5-6-terra-low-priority gpt-5-6-terra-medium-priority gpt-5-6-terra-high-priority gpt-5-6-terra-xhigh-priority gpt-5-6-terra-max-priority"],
  ["GPT-5.6 Luna", "gpt-5.6-luna", 1000000, "gpt-5-6-luna-none gpt-5-6-luna-low gpt-5-6-luna-medium gpt-5-6-luna-high gpt-5-6-luna-xhigh gpt-5-6-luna-max gpt-5-6-luna-none-priority gpt-5-6-luna-low-priority gpt-5-6-luna-medium-priority gpt-5-6-luna-high-priority gpt-5-6-luna-xhigh-priority gpt-5-6-luna-max-priority"],
  ["Grok 4.6", "grok-4.6", 500000, "grok-4-6-low grok-4-6-medium grok-4-6-high grok-4-6-xhigh"],
  ["Grok 4.7", "grok-4.7", 500000, "grok-4-7-low grok-4-7-medium grok-4-7-high grok-4-7-xhigh"],
  ["SWE-1.7", "swe-1.7", 262000, "swe-1-7 swe-1-7-medium"],
  ["Fusion", "fusion", 1000000, "fusion-claude-opus-5-5-medium-sidekick-swe-2-medium fusion-claude-opus-5-5-medium-fast-sidekick-swe-2-medium fusion-claude-opus-5-5-high-sidekick-swe-2-medium fusion-claude-opus-5-5-high-fast-sidekick-swe-2-medium"],
  ["Claude Opus 4.6", "claude-opus-4.6", 200000, "claude-opus-4-6 claude-opus-4-6-thinking claude-opus-4-6-1m claude-opus-4-6-thinking-1m"],
  ["GPT-5.4", "gpt-5.4", 272000, "gpt-5-4-none gpt-5-4-low gpt-5-4-medium gpt-5-4-high gpt-5-4-xhigh gpt-5-4-none-priority gpt-5-4-low-priority gpt-5-4-medium-priority gpt-5-4-high-priority gpt-5-4-xhigh-priority"],
  ["GPT-5.5", "gpt-5.5", 272000, "gpt-5-5-none gpt-5-5-low gpt-5-5-medium gpt-5-5-high gpt-5-5-xhigh gpt-5-5-none-priority gpt-5-5-low-priority gpt-5-5-medium-priority gpt-5-5-high-priority gpt-5-5-xhigh-priority"],
  ["GPT-5.4 Mini", "gpt-5.4-mini", 400000, "gpt-5-4-mini-low gpt-5-4-mini-medium gpt-5-4-mini-high gpt-5-4-mini-xhigh"],
  ["Claude Sonnet 4.6", "claude-sonnet-4.6", 200000, "claude-sonnet-4-6 claude-sonnet-4-6-thinking claude-sonnet-4-6-1m claude-sonnet-4-6-thinking-1m"],
  ["Nemotron 3 Ultra", "nemotron-3-ultra", 1000000, "nemotron-3-ultra-none nemotron-3-ultra-medium nemotron-3-ultra-high"],
  ["SWE-1.6", "swe-1.6", 200000, "swe-1-6"],
];
const DEVIN_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

function devinFamily(label: string, id: string, window: number | null, models: string[]): AgentChoices["families"][number] {
  return {
    id,
    label,
    options: models.map((model) => {
      const parts = model.split("-sidekick-")[0]!.split("-");
      const fast = ["fast", "priority"].includes(parts.at(-1)!);
      if (fast) parts.pop();
      const effort = DEVIN_EFFORTS.includes(parts.at(-1)!) ? parts.at(-1)! : null;
      // An id without an effort names its difference from the family's first, such as Thinking 1m.
      const rest = effort ? word(effort) : model.slice(models[0]!.length + 1).split("-").map(word).join(" ");
      return { model, effort, fast, label: [label, rest, fast ? "Fast" : ""].filter(Boolean).join(" "), window };
    }),
  };
}

export const PICKER_CHOICES: Record<string, AgentChoices> = {
  // Devin: each effort and fast pairing is its own model; its whole list.
  devin: { ai: "devin", fetchedAt: "2026-12-24T09:30:00Z", stale: false, families: DEVIN_FAMILIES.map(([label, id, window, models]) => devinFamily(label, id, window, models.split(" "))) },
  // Claude Code: one model per family, its efforts given apart; listed a while ago, so stale.
  claude: {
    ai: "claude",
    fetchedAt: "2026-12-20T09:30:00Z",
    stale: true,
    families: [
      { id: "opus", label: "Opus 5.5", options: EFFORTS.map((effort) => ({ model: "opus", effort, fast: false, label: `Opus 5.5 ${word(effort)}`, window: null })) },
      { id: "sonnet", label: "Sonnet 5", options: EFFORTS.map((effort) => ({ model: "sonnet", effort, fast: false, label: `Sonnet 5 ${word(effort)}`, window: null })) },
      { id: "haiku", label: "Haiku 4.5", options: [{ model: "haiku", effort: null, fast: false, label: "Haiku 4.5", window: null }] },
    ],
  },
  codex: {
    ai: "codex",
    fetchedAt: "2026-12-24T09:30:00Z",
    stale: false,
    families: [{ id: "gpt-6-sol", label: "GPT-6 Sol", options: EFFORTS.map((effort) => ({ model: "gpt-6-sol", effort, fast: false, label: `GPT-6 Sol ${word(effort)}`, window: null })) }],
  },
};

// The side-panel chat: an idle chat and a running one, and the past chats its history lists.

/** The idle side-panel chat's context, with the tokens of its last turn and of the whole chat. */
export const IDLE_CONTEXT: ContextTokens = {
  used: 300_000,
  window: 1_000_000,
  compacts_at: 500_000,
  last_turn: { input: 18_000, cache_read: 278_000, cache_write: 4_000, output: 2_000 },
  turns_total: { input: 96_000, cache_read: 1_240_000, cache_write: 31_000, output: 14_000 },
};

export const SIDE_PANE_STATES: { name: string; title: string; state: ChatState; longChip?: boolean }[] = [
  {
    name: "idle",
    title: "idle, the send button waiting for text, the context 60% of the way to compacting",
    state: chat({
      items: [
        ASKED,
        { kind: "assistant", id: "a1", text: FOUND, streaming: false },
        { kind: "ended", id: "e1", reason: "completed", error: null },
      ],
      // 60% of the way to compacting: the ring stays muted. Its popover breaks the last turn down.
      context: IDLE_CONTEXT,
    }),
  },
  {
    name: "running",
    title: "running: the send button is Stop, and Steer comes back beside it while the box holds text; the context at 92%",
    state: chat({
      status: "running",
      items: [
        ASKED,
        { kind: "step", id: "s1", tool: "search", title: "List the largest folders in ~", detail: "du -d 1 -h ~", status: "completed", started_at: Date.now() - 80_000 },
        { kind: "step", id: "s2", tool: "execute", title: "Measure ~/Library/Caches", detail: "du -sh ~/Library/Caches", status: "running", started_at: Date.now() - 12_000 },
        { kind: "assistant", id: "a1", text: FOUND.slice(0, 70), streaming: true },
      ],
      // 92%: the ring turns to the warning color.
      context: { used: 460_000, window: 1_000_000, compacts_at: 500_000, last_turn: { input: 9_000, cache_read: 446_000, cache_write: 3_000, output: 1_500 }, turns_total: { input: 120_000, cache_read: 2_900_000, cache_write: 40_000, output: 21_000 } },
    }),
  },
  {
    name: "new",
    title: "a new chat: no turn has reported its context, so the ring is empty, its popover already offering Compacts at",
    state: chat({}),
  },
  {
    name: "approval",
    title: "an approval whose title is a long API path, with no space or hyphen to break at: it wraps inside the 320-pixel column",
    state: chat({
      status: "needs_you",
      items: [
        ASKED,
        {
          ...DU,
          id: "p-path",
          title: "GET repos/acme/app/pulls/12/comments/reactions/summary",
          detail: "gh api repos/acme/app/pulls/12/comments/reactions/summary",
        },
      ],
    }),
  },
  {
    name: "long-chip",
    title: "a long permission chip, as Wooper's \"Full, in the review's sandbox\": its words end in \"…\", and the ring, the picker, and Send keep their places",
    state: chat({
      items: [ASKED, { kind: "assistant", id: "a1", text: FOUND, streaming: false }],
      context: IDLE_CONTEXT,
    }),
    longChip: true,
  },
];

const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;
const past = (id: string, title: string | null, minutes: number, more: Partial<ChatSummary> = {}): ChatSummary => ({
  id,
  title,
  started_at: minutesAgo(minutes + 20),
  last_at: minutesAgo(minutes),
  ai: "devin",
  model: "claude-opus-5-5-medium",
  status: "idle",
  messages: 6,
  ...more,
});

/** The past chats, newest first, in two pages: the history shows the first and "Load more" adds the second. */
export const CHAT_SUMMARIES: ChatSummary[][] = [
  [
    past("h1", "What takes the most space in my home folder?", 2, { status: "running" }),
    past("h2", "Clear the cargo targets of old branches", 50),
    past("h3", "Why is ~/Library/Caches 14 GB?", 4 * 60, { ai: "claude", model: "opus" }),
    past("h4", "Docker images I haven't run this month", 26 * 60, { status: "needs_you" }),
    past("h5", null, 3 * 24 * 60, { ai: "codex", model: null }),
  ],
  [
    past("h6", "node_modules under ~/repos older than 90 days", 9 * 24 * 60),
    past("h7", "Move the photo library to the external disk", 21 * 24 * 60, { ai: "claude", model: "sonnet" }),
  ],
];
