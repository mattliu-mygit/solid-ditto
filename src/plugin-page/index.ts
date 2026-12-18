// solid-ditto/plugin-page: a Prompting Time plugin page's side of page protocol 2, in plain
// TypeScript with no components or CSS, so it fits any page. It holds no plugin's data types.
export {
  callArgsRefusal,
  CallError,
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
export { ANSWER_TIMEOUT_MS, connectHost, parentLink, type HostConnection, type HostHandlers, type HostLink } from "./host";
export { createFakeHost, type FakeHost, type FakeHostOptions } from "./fakeHost";
export type { ThemeMode } from "../themeMode";
