// solid-ditto/chat: plain Solid 2 components for an agent chat. Import "solid-ditto/styles.css"
// once per page; restyle through the --sc-* variables. CopyButton, Kbd, and formatElapsed come
// from "solid-ditto".
export { AgentChat, type AgentChatActions, type AgentChatProps, type ChatItem, type ChatProposal, type ChatReply, type ChatState, type ChatStatus } from "./AgentChat";
export { ApprovalCard, type ApprovalCardProps } from "./ApprovalCard";
export { ChatView, type ChatItemContext, type ChatViewProps, type ChatViewQueue, type ChatViewStatus, type ChatViewThread } from "./ChatView";
export { CodeBlock, type CodeBlockProps } from "./CodeBlock";
export { Composer, type ComposerProps, type SendKey } from "./Composer";
export { EmptyState, type EmptyStateProps } from "./EmptyState";
export { ErrorNotice, type ErrorNoticeProps } from "./ErrorNotice";
export { Message, type MessageProps, type MessageRole } from "./Message";
export { Queue, type QueueItem, type QueueProps } from "./Queue";
export { Quote, type QuoteProps } from "./Quote";
export { StatusLine, type StatusLineProps } from "./StatusLine";
export { Step, Steps, type StepProps, type StepsProps, type StepTone } from "./Steps";
export { StreamingText, type StreamingTextProps } from "./StreamingText";
export { Suggestions, type SuggestionsProps } from "./Suggestions";
export { Thread, type ThreadHandle, type ThreadProps } from "./Thread";
