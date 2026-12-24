// solid-ditto: Ditto's core controls, Solid 2 components that read Sigil's --s-* CSS variables.
// Import "solid-ditto/styles.css" once per page. The chat components are in "solid-ditto/chat".
export { BulkProgress, type BulkProgressProps } from "./BulkProgress";
export { Button, IconButton, type ButtonProps, type IconButtonProps } from "./Button";
export { Checkbox, type CheckboxProps } from "./Checkbox";
export { CommandPalette, type CommandPaletteProps, type PaletteGroup, type PaletteItem } from "./CommandPalette";
export { ConfirmDialog, type ConfirmDialogProps } from "./ConfirmDialog";
export { CopyButton, type CopyButtonProps } from "./CopyButton";
export { Diff, diffLineSelector, type DiffFold, type DiffHighlight, type DiffMark, type DiffProps, type DiffSource, type DiffTarget, type DiffToken } from "./Diff";
export { excerptFile, type LineRange } from "./excerpt";
export { createFeedback, FEEDBACK_SLOW_MS, FeedbackLine, type FeedbackLineProps, type FeedbackResult, type FeedbackState } from "./Feedback";
export { highlightCode, type CodeToken } from "./highlight";
export { NumberField, TextField, type FieldProps, type NumberFieldProps, type TextFieldProps } from "./Field";
export * from "./icons";
export { ListRow, type ListRowProps } from "./ListRow";
export { Markdown, type FenceProps, type MarkdownProps } from "./Markdown";
export { Menu, type MenuItem, type MenuProps } from "./Menu";
export { createNarrowFold } from "./narrowFold";
export { SelectableList, type SelectableListProps } from "./SelectableList";
export { Select, type SelectOption, type SelectProps } from "./Select";
export { StatusDot, type Status, type StatusDotProps } from "./StatusDot";
export { changedSettings, fieldKey, formValue, leafFields, rangeError, settingFields, settingValue, valueAt, type FormValue, type LeafField, type SettingField } from "./settingsForm";
export { searchSettingFields, type SettingsSearchResult } from "./settingsSearch";
export { Highlight, SettingsSearch, SettingsSearchNotes, type SettingsSearchNotesProps, type SettingsSearchProps } from "./SettingsSearchBox";
export { Tabs, type Tab, type TabsProps } from "./Tabs";
export { Textarea, type TextareaProps } from "./Textarea";
export { applyTheme, type ThemeMode } from "./themeMode";
export { formatElapsed, formatLocalTime, type TimeInput } from "./time";
export { parsePatchFiles, type DiffLineAnnotation, type FileContents, type FileDiffMetadata } from "@pierre/diffs";
