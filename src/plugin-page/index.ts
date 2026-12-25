// solid-ditto/plugin-page: Prompting Time's page protocol 2 in plain TypeScript, with no components
// or CSS: the messages, limits, and checks both sides share, which Prompting Time's host imports
// too; the page's link to its host (connectHost), and a reader on it that doesn't pile up identical
// reads (createReader); and a fake host for a page's tests. It holds no
// plugin's data types.
export {
  allowedUrl,
  callArgsRefusal,
  CallError,
  confirmFlagsRefusal,
  MAX_CALL_ARGS,
  MAX_CALL_ARGS_LENGTH,
  MAX_CALLS_IN_FLIGHT,
  MAX_CALLS_QUEUED,
  PROTOCOL_VERSION,
  readHostMessage,
  readPageMessage,
  type ActionFailure,
  type ActionStage,
  type HostMessage,
  type HostUpdate,
  type PageMessage,
} from "./protocol";
export { connectHost, parentLink, type HostConnection, type HostHandlers, type HostLink } from "./host";
export { createReader, type Reader } from "./reader";
export { createFakeHost, type FakeHost, type FakeHostOptions } from "./fakeHost";
export type { ThemeMode } from "../themeMode";
