# Keyboard while the agent works: what other harnesses do

Checked 2026-12-09 against each product's own docs, keymaps, and source where it is open. "Steer"
below means the message reaches the running turn now (most products deliver it at the agent's next
tool call, without cancelling); "queue" means it waits until the turn ends. Where a cell says "not
documented", the product's docs and source we read don't say, and we didn't test the app.

## Per harness

| Harness | Stop the turn | Enter while it runs | The other action | Tab while it runs | Esc precedence and the draft |
| --- | --- | --- | --- | --- | --- |
| Claude Code CLI | Esc, or Ctrl+C [1] | queues; a queued message reaches Claude after the current tool calls, in the same turn [1] | Ctrl+Enter sends what you queued now, interrupting if needed [1] [2] | accepts an autocomplete suggestion; no queue role [1] | an open dialog or footer selection takes Esc first; the draft stays (Esc Esc clears it) [1] [2] |
| Claude Code Desktop | Esc, or the stop button [3] | sends a correction Claude reads after the current action [3] | not documented | accepts a suggested prompt in an empty box [3] | not documented |
| Claude Code in VS Code | stop button [4] | not documented separately | not documented | not documented | Shift+Enter is a newline; `useCtrlEnterToSend` swaps to ⌘/Ctrl+Enter [4] |
| Codex CLI | Esc (`chat.interrupt_turn`), Ctrl+C [5] [6] | steers into the current turn [5] [6] | Tab queues for the next turn [5] [6] | queues | Esc interrupts only with no popup or modal open and no shortcut overlay [7]; on interrupt, queued messages go back into the composer unsent [8] |
| Codex IDE extension / ChatGPT app | stop button; no key documented | queues by default (`chatgpt.followUpQueueMode`: `queue` or `steer`); the app has the same "Follow-up behavior" setting [9] [10] | ⌘/Ctrl+Shift+Enter inverts the setting for one message [9] | not documented | not documented |
| Cursor (editor agent chat) | ⌘/Ctrl+Shift+Backspace, or the stop button [11] | queues [11] [12] | ⌘/Ctrl+Enter sends now, steering at the next tool call [11] [12] | cycles to the next message [11] | Esc unfocuses the box; it doesn't stop [11] |
| Cursor (Agents window, cursor.com/agents) | stop button | steers at the next tool call ("Send now", or Enter twice) [12] | Tab queues [12] | queues | not documented |
| GitHub Copilot Chat in VS Code | Ctrl+Esc on macOS, ⌘/Ctrl+Esc elsewhere (Alt+Backspace on Windows), or the stop button [13] | steers by default (`chat.requestQueuing.defaultAction`, default `steer`) [14] [15] | Alt+Enter does the other one; the Send dropdown also offers "Stop and Send" [14] [16] | not bound by chat | Esc cancels editing an earlier request [13] |
| Gemini CLI | Esc ("esc to cancel"), Ctrl+C [17] [18] | queues; with the experimental `modelSteering` setting on, steers [19] | Tab queues [17] [20] | queues, when the box has text and no completion is open [20] | the shortcuts panel takes Esc first [20]; Esc Esc clears the draft [17] |
| Devin CLI | Esc twice within 3 s, or Ctrl+C with an empty draft [21] | steers at Devin's next step [22] | ⌘/Ctrl+Enter queues [22] | not bound | Ctrl+C clears the draft first [21] |
| Devin Desktop | stop button; no key documented | steers [23] | ⌘/Ctrl+Enter queues [23] | not documented | ↑ in an empty box pulls back the last queued message [23] |
| Windsurf Cascade | stop button; no key documented | queues [24] | Enter on an empty box sends the next queued message now [24] | not documented | not documented |
| Zed agent panel | Esc in the message box (`editor::Cancel`), or the stop button, whose tooltip shows that key [25] [26] | queues [27] | ⌘⇧↵ interrupts and sends; Enter on an empty box sends the first queued message; a queued message can be toggled to Steer [26] [27] | not bound by the agent panel | open thread search takes Esc first [25] |
| ChatGPT web | stop button | the send button turns into Stop while it answers; not documented further | none documented | not documented | OpenAI keeps the web shortcut list inside the app (⌘/Ctrl+/) [28]; third-party lists say Esc stops, but a forum thread reports it stopped working in 2025 [29] (not verified) |

Whether a keyboard user can Tab to Stop: the terminal harnesses have no focusable buttons, so Esc
or Ctrl+C is the keyboard path. In the GUI harnesses Stop is an ordinary toolbar button; we didn't
verify their Tab order. Focus after stopping: Claude Code keeps the draft so you can redirect [1],
and Codex puts queued messages back in the composer [8]; the others don't document it.

## Consensus

- **Esc stops the turn while the box has the focus.** Claude Code (CLI and Desktop), Codex CLI,
  Gemini CLI, and Zed. Devin CLI wants it twice. VS Code uses Ctrl+Esc and Cursor
  ⌘⇧⌫, so Esc stays free for leaving the box.
- **Something open takes Esc first**: a dialog, popup, overlay, or search bar (Claude Code, Codex,
  Gemini, Zed), and Esc while editing a message cancels that edit (VS Code, Zed).
- **One Esc never clears the draft.** Clearing takes Esc Esc (Claude Code, Gemini) or Ctrl+C.
- **Enter while running splits evenly.** Enter steers in Codex CLI, Devin (CLI and Desktop),
  Copilot in VS Code, Cursor's Agents window, and Gemini with steering on. Enter queues in Claude
  Code (whose queue still reaches the running turn after tool calls), Cursor's editor chat, Gemini,
  Zed, Windsurf, and the Codex IDE extension. The newer changes moved toward steering: Devin changed
  Enter to steer in October 2026, Cursor 3.25 and its Agents window steer, and VS Code's default is
  `steer`. Several make it a setting (Codex IDE, ChatGPT app, VS Code, Gemini).
- **The other action is a modified Enter in GUI apps, Tab in terminals.** Tab queues in Codex CLI,
  Gemini CLI, and Cursor's web Agents window. Where a page has focusable controls, the GUIs use a
  modified Enter: ⌘/Ctrl+Enter (Devin Desktop, Cursor, Claude Code's send-now), Alt+Enter (VS Code),
  or ⌘/Ctrl+Shift+Enter (Codex IDE, Zed).

## What this library does (0.16.0)

- Esc in the box presses Stop when Stop is shown and enabled (`escapeStops`, default on). It calls
  `preventDefault()`, keeps the draft, and does nothing without Stop, so a panel's own Esc still
  works. The app's `onKeyDown` runs first, so an app's menu on the box closes on Esc and calls
  `preventDefault()`. The Queue's editor handles its own Esc. Nothing happens during IME
  composition.
- With `onSteer` and `onQueue`, the send key steers and the send key with one more modifier queues
  (`sendWhileRunning: "queue"` swaps them): Enter and ⌘/Ctrl+Enter with `sendKey="enter"`,
  ⌘/Ctrl+Enter and ⌘/Ctrl+Shift+Enter with `sendKey="mod-enter"`.
- Tab always moves the focus, so a keyboard user reaches the send button and Stop. A click on
  either puts the focus back in the box, since each goes away as the turn ends or starts.

## Sources

1. Claude Code, Interactive mode: https://code.claude.com/docs/en/interactive-mode (keyboard
   shortcuts; "Queue messages while Claude works"; "Take back what you queued")
2. Claude Code, Keybindings (`chat:cancel`, `chat:queueSubmit`, `chat:sendNow`):
   https://code.claude.com/docs/en/keybindings
3. Claude Code Desktop, keyboard shortcuts and "redirect Claude":
   https://code.claude.com/docs/en/desktop
4. Claude Code in VS Code: https://code.claude.com/docs/en/vs-code
5. Codex CLI reference, interactive shortcuts ("Press Tab while Codex is working to queue…",
   "Press Enter while Codex is working to inject new instructions into the current turn"):
   https://developers.openai.com/codex/cli/reference
6. Codex source, default keymap (`interrupt_turn: Esc`, `submit: Enter`, `queue: Tab`):
   https://github.com/openai/codex/blob/12bf8906b756512aac0102d76b2048c5b9a06dec/codex-rs/tui/src/keymap.rs#L2026-L2043
7. Codex source, `should_interrupt_running_task`:
   https://github.com/openai/codex/blob/12bf8906b756512aac0102d76b2048c5b9a06dec/codex-rs/tui/src/bottom_pane/mod.rs#L1942-L1950
8. Codex source, interrupt restores queued input:
   https://github.com/openai/codex/blob/31519549/codex-rs/tui/src/chatwidget/input_restore.rs
9. Codex IDE extension settings (`chatgpt.followUpQueueMode`, ⌘/Ctrl+Shift+Enter):
   https://developers.openai.com/codex/ide/settings
10. ChatGPT/Codex app settings ("Follow-up behavior"): https://developers.openai.com/codex/app/settings
11. Cursor keyboard shortcuts (Chat): https://cursor.com/docs/configuration/kbd
12. Cursor Agent overview ("Queued messages", "Steer a running agent"):
    https://cursor.com/docs/agent/overview
13. VS Code source, `CancelAction` and `CancelEdit` keybindings:
    https://github.com/microsoft/vscode/blob/2db3061a722685fa020b841c4c7089d389f93400/src/vs/workbench/contrib/chat/browser/actions/chatExecuteActions.ts#L890-L995
14. VS Code source, `ChatQueueMessageAction` and `ChatSteerWithMessageAction` keybindings:
    https://github.com/microsoft/vscode/blob/2db3061a722685fa020b841c4c7089d389f93400/src/vs/workbench/contrib/chat/browser/actions/chatQueueActions.ts#L64-L150
15. VS Code source, `chat.requestQueuing.defaultAction` default:
    https://github.com/microsoft/vscode/blob/2db3061a722685fa020b841c4c7089d389f93400/src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts#L2034
16. VS Code docs, "Send messages while a request is running":
    https://code.visualstudio.com/docs/chat/chat-overview
17. Gemini CLI keyboard shortcuts (`basic.cancel`, `input.queueMessage`, Esc Esc):
    https://github.com/google-gemini/gemini-cli/blob/main/docs/reference/keyboard-shortcuts.md
18. Gemini CLI source, "esc to cancel":
    https://github.com/google-gemini/gemini-cli/blob/47337ee168e88a99efc7a3f88fefcb539156d9e6/packages/cli/src/ui/components/LoadingIndicator.tsx#L81
19. Gemini CLI source, `handleFinalSubmit` (steering when `isModelSteeringEnabled()`, else queue):
    https://github.com/google-gemini/gemini-cli/blob/47337ee168e88a99efc7a3f88fefcb539156d9e6/packages/cli/src/ui/AppContainer.tsx#L1643-L1720
20. Gemini CLI source, `InputPrompt` (shortcuts panel takes Esc first; Tab queues):
    https://github.com/google-gemini/gemini-cli/blob/47337ee168e88a99efc7a3f88fefcb539156d9e6/packages/cli/src/ui/components/InputPrompt.tsx#L740-L780
21. Devin CLI keyboard shortcuts: https://docs.devin.ai/cli/reference/keyboard-shortcuts
22. Devin CLI changelog (v3000.11.92 steering; v3000.11.205): https://docs.devin.ai/cli/changelog/stable
23. Devin Desktop changelog ("Pressing Enter while Devin is working steers…"; editing queued
    messages): https://docs.devin.ai/desktop/changelog
24. Cascade, "Queued Messages": https://docs.devin.ai/desktop/cascade
25. Zed source, `MessageEditorEvent::Cancel` closes thread search, else cancels generation:
    https://github.com/zed-industries/zed/blob/9c4be0217f90527a842a388200f8ef0bd88dacdd/crates/agent_ui/src/conversation_view/thread_view.rs#L1472-L1479
26. Zed default macOS keymap (`AcpThread > Editor`: `cmd-shift-enter` SendImmediately, queue
    bindings; `Editor`: `escape` editor::Cancel):
    https://github.com/zed-industries/zed/blob/main/assets/keymaps/default-macos.json
27. Zed docs, Agent Panel, "Queueing Messages":
    https://github.com/zed-industries/zed/blob/main/docs/src/ai/agent-panel.md
28. ChatGPT app commands and shortcuts: https://learn.chatgpt.com/docs/reference/commands
29. OpenAI community, "Add keyboard shortcut to stop generating":
    https://community.openai.com/t/add-keyboard-shortcut-to-stop-generating-the-current-response/783840
