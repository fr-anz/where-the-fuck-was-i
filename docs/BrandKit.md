# Where The Fuck Was I?

## Default view

Pair [Raycast’s searchable list](https://developers.raycast.com/api-reference/user-interface/list) with [Linear’s filtering](https://linear.app/docs/filters) and compact task details. Use lucide-react icons at 15px with 1.75px strokes. Pair icons with verbs and give icon-only controls accessible names and tooltips.

Skip eyebrows, introductory paragraphs and decorative banners.

## Desktop

Use a centered, fixed 660×420 Electron window on Linux, macOS and Windows. Keep Filter slots, Detect and Quicksave in a 44px header. Use a 204px independently scrolling list beside a 456px detail pane with two lines per slot, right-aligned age and a 6px selection radius.

Place the editable title and next move above the file, branch, drift, window shortcuts and optional clue. Show Save only for edits. Open location, Files, Voice, Clue and Share inline on demand. Keep “Uploads clip to AssemblyAI” beside Transcribe.

Anchor Voice, Clue, Share, delete and status on the left of the 42px action bar and Resume on the right. Ctrl+S captures a new slot. Ctrl+Enter resumes the selection. On macOS, show ⌘S and ⌘Enter.

## Browser

Center a 720px column. Use a 44px bar for the brand, remaining time and Claim or Return. Follow the task with paths, a short commit ID and any quoted excerpt. Group the cloud action, numbered editor and test output in one dark frame with an 8px radius. Keep “Pinned demo · local edits stay local” below it.

## Visual tokens

| Element | Value |
| --- | --- |
| Canvas, sidebar, selection | `#FFFFFF`, `#F6F5F2`, `#EAE8E2` |
| Ink, secondary ink | `#18181B`, `#63636A` |
| Hairline | 1px black at 8% opacity |
| Single primary action | `#D9481E` |
| Code frame | `#18181A` |
| Controls | Plus Jakarta Sans or system, 13–14px |
| Sidebar title and preview | 13px bold and 12px regular |
| Desktop title and note | 17px bold and 14px at 1.55 line height |
| Browser title and body | 20px bold and 14px at 1.6 line height |
| Code, file paths and commit IDs | JetBrains Mono |

Bundle the fonts locally. Reserve amber for workspace changes and pair test colors with explicit pass or fail text.
