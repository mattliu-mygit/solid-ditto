// Invented data for the gallery: a review of a cache config change, and an agent chat about disk space.
import type { AgentChoices, ChatItem, ChatState, ChatSummary } from "../src/chat";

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

export const PICKER_CHOICES: Record<string, AgentChoices> = {
  // Devin: each effort and fast pairing is its own model.
  devin: {
    ai: "devin",
    fetchedAt: "2026-12-24T09:30:00Z",
    stale: false,
    families: [
      {
        id: "claude-opus-5-5",
        label: "Claude Opus 5.5",
        options: EFFORTS.flatMap((effort) => [
          { model: `claude-opus-5-5-${effort}`, effort, fast: false, label: `Claude Opus 5.5 ${word(effort)}`, window: null },
          { model: `claude-opus-5-5-${effort}-fast`, effort, fast: true, label: `Claude Opus 5.5 ${word(effort)} Fast`, window: null },
        ]),
      },
      { id: "swe-2", label: "SWE-2", options: [{ model: "swe-2", effort: null, fast: false, label: "SWE-2", window: null }] },
      { id: "gpt-6-sol", label: "GPT-6 Sol", options: EFFORTS.map((effort) => ({ model: `gpt-6-sol-${effort}`, effort, fast: false, label: `GPT-6 Sol ${word(effort)}`, window: null })) },
    ],
  },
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

export const SIDE_PANE_STATES: { name: string; title: string; state: ChatState }[] = [
  {
    name: "idle",
    title: "idle, the send button waiting for text, the context 60% of the way to compacting",
    state: chat({
      items: [
        ASKED,
        { kind: "assistant", id: "a1", text: FOUND, streaming: false },
        { kind: "ended", id: "e1", reason: "completed", error: null },
      ],
      // 60% of the way to compacting: the ring stays muted.
      context: { used: 300_000, window: 1_000_000, compacts_at: 500_000 },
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
      context: { used: 460_000, window: 1_000_000, compacts_at: 500_000 },
    }),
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
