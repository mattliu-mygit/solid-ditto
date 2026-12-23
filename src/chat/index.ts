// solid-ditto/chat: plain Solid 2 components for an agent chat. Import "solid-ditto/styles.css"
// once per page; the chat reads Sigil's --s-* variables, as the core controls do.
export { AgentChat, type AgentChatActions, type AgentChatProps, type ChatItem, type ChatProposal, type ChatReply, type ChatState, type ChatStatus } from "./AgentChat";
export { AgentPicker, CONTEXT_BUDGETS, type AgentChoice, type AgentChoiceOption, type AgentChoices, type AgentPickerProps } from "./AgentPicker";
export type { Ai, ChatList, ContextTokens } from "./agentChat.gen";
export { ApprovalCard, type ApprovalCardProps } from "./ApprovalCard";
export { ChatHistory, NewChatButton, type ChatHistoryProps, type ChatSummary, type NewChatButtonProps } from "./ChatHistory";
export { ChatView, type ChatViewProps, type ChatViewStatus } from "./ChatView";
export { Composer, type ComposerLayout, type ComposerProps, type SendKey } from "./Composer";
export { ComposerChip, type ComposerChipProps } from "./ComposerChip";
export { ContextRing, type ContextBreakdown, type ContextRingProps, type ContextUsage, type TurnTokens } from "./ContextRing";
export { EmptyState, type EmptyStateProps } from "./EmptyState";
export { ErrorNotice, type ErrorNoticeProps } from "./ErrorNotice";
export { Message, type MessageProps, type MessageRole } from "./Message";
export { Queue, type QueueItem, type QueueProps } from "./Queue";
export { Quote, type QuoteProps } from "./Quote";
export { SplitPane, type SplitPaneProps } from "./SplitPane";
export { StatusLine, type StatusLineProps } from "./StatusLine";
export { Step, Steps, type StepProps, type StepsProps, type StepTone } from "./Steps";
export { StreamingText, type StreamingTextProps } from "./StreamingText";
export { Suggestions, type SuggestionsProps } from "./Suggestions";
export { Thread, type ThreadHandle, type ThreadProps } from "./Thread";
