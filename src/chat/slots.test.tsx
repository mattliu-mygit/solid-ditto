import { describe, expect, it } from "vitest";
import { AgentChat } from "./AgentChat";
import { ApprovalCard } from "./ApprovalCard";
import { ChatView } from "./ChatView";
import { CodeBlock } from "./CodeBlock";
import { Composer } from "./Composer";
import { EmptyState } from "./EmptyState";
import { ErrorNotice } from "./ErrorNotice";
import { Message } from "./Message";
import { Queue } from "./Queue";
import { Quote } from "./Quote";
import { StatusLine } from "./StatusLine";
import { Step, Steps } from "./Steps";
import { StreamingText } from "./StreamingText";
import { render } from "../test/render";

// Each read of a JSX prop builds it anew, so a component that reads a slot in a condition and again
// in its body would build the app's element twice: an app renderer (Markdown, a highlighter) would
// run twice, and the copy nobody sees would keep updating. Each slot here must build its element once.
let built = 0;
function Slot() {
  built++;
  return <span>slot</span>;
}
const noop = () => {};

describe("slots", () => {
  it.each([
    ["Quote", 2, () => <Quote source={<Slot />}><Slot /></Quote>],
    ["EmptyState", 3, () => <EmptyState title={<Slot />} actions={<Slot />}><Slot /></EmptyState>],
    ["ErrorNotice", 2, () => <ErrorNotice title={<Slot />}><Slot /></ErrorNotice>],
    ["CodeBlock", 1, () => <CodeBlock code="x"><Slot /></CodeBlock>],
    ["ApprovalCard", 5, () => <ApprovalCard title="t" source={<Slot />} scope={<Slot />} actions={<Slot />} status={<Slot />}><Slot /></ApprovalCard>],
    ["Message", 6, () => <Message role="assistant" author={<Slot />} meta={<Slot />} headerActions={<Slot />} context={<Slot />} actions={<Slot />}><Slot /></Message>],
    ["StatusLine", 1, () => <StatusLine label="Asking…"><Slot /></StatusLine>],
    ["StreamingText", 1, () => <StreamingText><Slot /></StreamingText>],
    ["Steps", 4, () => <Steps label="l" summary={<Slot />} note={<Slot />} intro={<Slot />} defaultOpen><Slot /></Steps>],
    ["Step", 4, () => <Step title="t" status={<Slot />} meta={<Slot />} note={<Slot />} open onToggle={noop}><Slot /></Step>],
    ["Step without a toggle", 1, () => <Step title="t" noDetail={<Slot />} />],
    ["Composer", 5, () => <Composer value="x" onInput={noop} onSubmit={noop} top={<Slot />} notice={<Slot />} toolbar={<Slot />} footer={<Slot />} disabledReason={<Slot />} />],
    ["Composer's running hint", 1, () => <Composer value="x" onInput={noop} onSubmit={noop} running onQueue={noop} runningHint={<Slot />} />],
    ["Queue", 1, () => <Queue items={[{ id: 1, text: "q" }]} onRemove={noop} onEdit={noop} onSaveEdit={noop} onCancelEdit={noop} footer={<Slot />} />],
    ["ChatView's status and queue", 2, () => (
      <ChatView
        items={[]}
        itemKey={() => 1}
        renderItem={() => null}
        status={{ label: <Slot />, slowAfter: 10_000 }}
        queue={{ items: [{ id: 1, text: "q" }], onRemove: noop, onEdit: noop, onSaveEdit: noop, onCancelEdit: noop, footer: <Slot /> }}
        value=""
        onInput={noop}
        onSubmit={noop}
      />
    )],
    ["AgentChat's renderText and renderProposal", 2, () => (
      <AgentChat
        state={{ format: 1, id: "c", status: "running", items: [{ kind: "assistant", id: "a", text: "t", streaming: true }, { kind: "proposal", id: "p", title: "t", body: "b", target: "x" }], queue: [], queue_held: false }}
        actions={{ send: noop, steer: noop, stop: noop, answer: noop, queueEdit: noop, queueRemove: noop, queueResume: noop }}
        renderText={() => <Slot />}
        renderProposal={() => <Slot />}
      />
    )],
    ["AgentChat's empty", 1, () => (
      <AgentChat
        state={{ format: 1, id: "c", status: "idle", items: [], queue: [], queue_held: false }}
        actions={{ send: noop, steer: noop, stop: noop, answer: noop, queueEdit: noop, queueRemove: noop, queueResume: noop }}
        empty={<Slot />}
      />
    )],
  ])("%s builds each slot once", (_name, slots, view) => {
    built = 0;
    render(view);
    expect(built).toBe(slots);
  });
});
