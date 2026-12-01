# Alert and Confirm Dialogs Show Their Messages as Text

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-27
**Repo**: https://github.com/concord-consortium/cloud-file-manager
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

CFM's alert and confirm dialogs insert their message into the page as HTML, so a document name or link that contains markup runs script in the host app. This change makes both dialogs show their message as plain text, keeping `<br>` as a line break, and rewrites the two CFM messages that were built as HTML.

## Project Owner Overview

A link can carry a document name or address that holds markup. When CFM cannot load that document, its error dialog renders the name as HTML, so the markup can run script in the host app. Kirk Swenson reproduced this in a released CODAP with a harmless marker script; the details are in Jira, not here. The same weakness sits under every CFM error or question that quotes a document name or link, including the delete and overwrite questions and, once partner configurations ship, partner-supplied document names.

After this change, a dialog shows markup as the characters it is made of, and nothing in it runs. That is the only visible difference for apps that use CFM. Two of CFM's own long messages (the "Copy Error" instructions and the retired Concord Cloud notice) are rewritten as plain text, and the Concord Cloud notice now shows its translated sentences instead of a broken template. CODAP picks the fix up by moving to the CFM release that contains it (CODAP-1772), with no CODAP code change.

## Background

`AlertDialogView` (`src/code/views/alert-dialog-view.tsx`) and `ConfirmDialogView` (`src/code/views/confirm-dialog-view.tsx`) both render `message` with `dangerouslySetInnerHTML`. They are the only two uses of `dangerouslySetInnerHTML` in `src/`. Every `client.alert` reaches the first through `CloudFileManagerUI.alertDialog`, and every `client.confirm` / `client.confirmDialog` reaches the second through `CloudFileManagerUI.confirmDialog`; `AppView` renders whichever is in its state.

**Messages that interpolate text a user or a link controls** (all checked in master's source):

- Alert, from a load failure in `client.openProviderFile` / `openUrlFile` / `openSharedContent` and the other open paths, which pass the provider's error string to `client.alert`:
  - read-only provider: `Unable to load '<name>'` (two sites) and `No contents found for <label> provider`. The name comes from the `#file=<urlDisplayName>:<name>` hash, so this is the path Kirk's repro uses.
  - URL provider: `Unable to load document from '<url>'`, from `#file=https://...`.
  - S3 share provider: `Unable to load <id>`, from `#shared=<id>`, and `Unable to load '<name>': <error>`.
  - local storage, LARA and test providers: their own `Unable to load ...` strings.
- Alert, from translated strings that take `%{filename}`: `~FILE_DIALOG.FILE_NOT_FOUND`, `~FILE_DIALOG.REMOVED_MESSAGE`, and the document store's `~DOCSTORE.*_ERROR` strings. `translate` substitutes the raw value.
- Confirm, from translated strings that take `%{filename}`: `~FILE_DIALOG.OVERWRITE_CONFIRM` (the file dialog's Save over an existing file, and Google Drive's picker when the user picks an existing Drive file, whose name can come from a file someone shared with them) and `~FILE_DIALOG.REMOVE_CONFIRM` (Delete in the file dialog).
- Alert, from the autosave failure in `client.ts`, which appends `<br><br>` and `~FILE_STATUS.CONTINUE_SAVE` to the provider's error.
- Alert, from host apps: CODAP v3 passes its own error messages to `client.alert`.

**Messages that rely on HTML today:**

- `<br>`: the five `~DOCSTORE.*_ERROR` strings use `<br><br>` in English, and every one of the 18 other language files carries them too except `ko.json` (none) and `he.json` (3 of 5). The autosave failure above adds one. No language file contains any other tag.
- The Copy Error alert in `client.ts` `saveCopiedFile`: a `<div>` with `<p>` paragraphs and an `<ol>` list, with inline styles.
- `DocumentStoreProvider.deprecationMessage()`: `<div>`, `<p>` and `<strong>`. It is shown in an alert (`onProviderTabSelected`) and in a confirm (`fileOpened`). It is already broken: both `tr(...)` calls lack the `${` that would run them, so it shows the literal text `tr('~CONCORD_CLOUD_DEPRECATION.SHUT_DOWN_MESSAGE')}`.
- The Google sign-in confirm passes an empty message, which `.login-to-google-confirm-dialog` hides.

**Host apps:** CODAP v3 is the only repo in the concord-consortium organization that depends on the npm package (`~2.3.2`), and every message it passes to `client.alert` is plain text; it does not call `confirm`. CODAP v2 builds its own 1.9.x CFM. SageModeler (`building-models`) loads an unversioned CFM build from `cloud-file-manager.concord.org` and makes no CFM alert or confirm calls. CFM's Cypress helper reads `.alert-dialog-message` and matches text with `contain`.

**Release:** this is its own branch and PR off master, with no early patch release, since the dialogs have rendered HTML for years (Doug, 2026-11-25). CODAP-1772 moves CODAP onto the CFM release that contains it.

The alert half of this design was worked out and measured on master while CFM-25 was specced, before the fix moved to its own story; this spec reuses it and extends it to the confirm dialog.

## Requirements

### Dialog rendering

- **R1.** The alert dialog shows its message as text. Markup in the message appears as its literal characters, creates no element in the message container, and runs no script or event handler.
- **R2.** The confirm dialog shows its message as text under the same rule as R1.
- **R3.** In both dialogs, `<br>` is the one tag honored, as a line break, in any of the forms `<br>`, `<BR>`, `<br/>` and `<br />`. A newline character (`\n`) in a message also shows as a line break. No other tag or entity is interpreted: `&amp;` shows as those five characters.
- **R4.** Both dialogs accept a message that is not a string (callers pass `Error` objects and `any`) and show its string form; `null` or `undefined` shows an empty message. Neither dialog throws on such a message.
- **R5.** Both dialogs apply one shared rule for turning a message into displayed text, so the alert and confirm cannot drift apart.
- **R6.** Message layout otherwise stays as it is: centered, same font, size and color, and the Google sign-in confirm's empty, hidden message is unaffected. The two messages R10 and R11 rewrite lose their inline left alignment and are centered like every other message.

### Reachable sources

- **R7.** The read-only provider's `Unable to load '<name>'` message, opened from a `#file=<urlDisplayName>:<name>` link whose name holds markup, shows the name literally in the alert and runs nothing. The same holds for the URL provider's `Unable to load document from '<url>'` from a `#file=https://...` link.
- **R8.** Providers keep building their messages from the raw name or link: no provider escapes HTML in its own message, since the dialogs now show text and an escaped name would display as `&lt;...`.
- **R9.** The overwrite and delete confirms show a document name that holds markup literally and run nothing.

### Callers that relied on HTML

- **R10.** The Copy Error alert is plain text: its two sentences as paragraphs separated by a blank line, followed by the three steps as numbered lines (`1.` to `3.` written into the text, since there is no list element). It contains no markup.
- **R11.** The Concord Cloud deprecation message is plain text: the translated `~CONCORD_CLOUD_DEPRECATION.SHUT_DOWN_MESSAGE` and `~CONCORD_CLOUD_DEPRECATION.PLEASE_SAVE_ELSEWHERE` sentences separated by a blank line, in both the alert and the confirm that show it.
- **R12.** Translated strings and language files stay unchanged; their `<br>` line breaks keep working through R3.

### Compatibility and tests

- **R13.** The public API is unchanged: `client.alert`, `client.confirm` and `client.confirmDialog` keep their signatures, and there is no option to render a message as HTML. The one behavior change for host apps is that markup in a message they pass now shows as text.
- **R14.** Unit tests cover R1 to R4 for both dialogs, the read-only and URL provider paths of R7 end to end from the client to the rendered alert, the overwrite confirm of R9, and the rewritten messages of R10 and R11. Each test that guards R1 to R3 and R7 to R11 fails on master. R4's non-string test passes on master, because `innerHTML` already coerced its value; it guards the coercion instead, failing if the shared rule stops converting non-strings. The existing `should render HTML message content` tests in both dialogs' test files, which assert the old behavior, are replaced.

## Technical Notes

- Files: `src/code/views/alert-dialog-view.tsx`, `src/code/views/confirm-dialog-view.tsx`, a shared message helper, `src/style/components/alert-dialog.styl` and `confirm-dialog.styl` (`white-space: pre-line`, for R3's line breaks), `src/code/client.ts` (`saveCopiedFile`), `src/code/providers/document-store-provider.ts` (`deprecationMessage`), the two dialogs' tests, `src/code/client.test.ts`, and two new test files (`dialog-message-sources.test.tsx`, `document-store-provider.test.ts`).
- React escapes a text child, so a text child closes every interpolated source at once, including any added later; escaping per provider would leave the next one open.
- `innerHTML` coerced a non-string `message` silently; a React child that is an `Error` object would throw, hence R4's `String()` coercion.
- `ConfirmDialogParams.message` and `AlertDialogViewProps.message` stay typed `string`; `client.confirm(message: any)` and the `Error`-passing callers are why R4 handles other values at run time.
- Measured on master (throwaway build, then reverted): Jest has 237 tests. With both dialogs rendering text, the two HTML-assertion tests fail as expected and the new checks pass; tsc and `npm run lint` are clean. Of the new checks, all but the non-string and null-message ones fail on master (innerHTML already coerced those).
- Checked in the built demo (`examples/all-providers.html`, Chromium) with the throwaway fix: a read-only provider link whose document name holds an `img` tag with an event handler shows `Unable to load '<img ...>'` as text, with no child element and the handler not run; a `client.confirm` carrying the same markup plus `<br>` shows it as text on two lines; the Copy Error alert shows its paragraphs and numbered steps centered. Dropping the `String()` coercion makes the non-string test throw `Objects are not valid as a React child`.
- With `white-space: pre-line`, a newline already in a message now shows as a line break where `innerHTML` collapsed it to a space. Three translated dialog strings end in `\n` (`fa` `~SHARE_UPDATE.MESSAGE`; `es` `~DOCSTORE.SAVE_403_ERROR` and `~DOCSTORE.SAVE_DUPLICATE_ERROR`); measured in Chromium, a trailing newline adds no height under `pre-line` (16px for `abc` and `abc\n`), so they look the same. CODAP's uncaught-error alert quotes `error.message`, which can hold newlines; those now break lines, which reads better.
- `onProviderTabSelected` checks `this.deprecationMessage()` for truthiness, which is always true; the rewritten message is still non-empty, so that behavior is unchanged.

## Out of Scope

- Any CODAP change, and moving CODAP onto the fixed release (CODAP-1772).
- A patch release or version bump of CFM (see Release above).
- An HTML opt-in or an HTML sanitizer for dialog messages (see the judgment call below).
- Other dialogs (rename, share, download, select-interactive-state): none renders a message as HTML.
- CFM-25's work (partner options, read-only `jsonp: false`). Both stories edit `src/code/client.ts`, in hunks about 600 lines apart that merge cleanly in either order (accepted by Doug, 2026-11-25).
- Fixing `onProviderTabSelected`'s always-true check, or retiring the Concord Cloud provider.

## Open Questions

### RESOLVED: Judgment call: text with no HTML opt-in, rather than an opt-in flag or a sanitizer
**Context**: Kirk's fix options were text by default with an explicit HTML opt-in, or sanitizing.
**Options considered**:
- A) Text only, `<br>` mapped to a line break.
- B) Text by default plus an `html: true` option for callers that need markup.
- C) Keep HTML and sanitize it.

**Decision**: A. The audit found no caller that needs markup beyond `<br>`: CFM's two HTML messages read as well in text, and CODAP v3 passes plain text. An opt-in is an API whose only use would be to reopen the sink, and a sanitizer adds a dependency and a policy to keep current for no displayed benefit.

### RESOLVED: Judgment call: providers keep interpolating raw names
**Context**: Jira's AI instructions suggest that the read-only provider, independently, not interpolate a raw name, or escape it.
**Options considered**:
- A) Leave provider messages as they are; the dialog shows them as text.
- B) Escape the name in the provider as well.
- C) Drop the name from the message.

**Decision**: A. With R1 in place, escaping in the provider would show `&lt;img ...&gt;` to the user, and dropping the name loses useful information. The Jira expectation ("does not execute markup contained in the file name") is met by R7, and its test exercises the provider's real message.

### RESOLVED: Judgment call: honor `<br>` rather than rewrite the language files
**Context**: Five translated error strings and the autosave failure use `<br>` for line breaks.
**Options considered**:
- A) Map `<br>` to a newline in the shared helper.
- B) Replace `<br>` with `\n` in all language files and `client.ts`.

**Decision**: A. The language files are managed through POEditor, so editing 19 of them by hand would be overwritten or drift; a `<br>` carries no attribute or script once mapped to a newline.

### RESOLVED: Low confidence: no other host passes HTML on purpose
**Context**: The audit covered CODAP v3 (the only npm consumer in the organization), CODAP v2's own CFM build and SageModeler's source, plus a GitHub code search for CFM references. An app outside the organization, or a dynamically built message in a host, could still pass markup it means to render.
**Options considered**:
- A) Accept: the change shows such markup as text, which is safe and visible, and the release notes say so.
- B) Search further before implementing.

**Decision**: A. The failure mode is safe and visible (the markup shows as text), which is exactly the one change other apps are meant to see, and R13 names it so the release notes carry it. A further search has nowhere left to look inside the organization.

### RESOLVED: How much the public repo says about the vulnerability
**Context**: The repo is public, and released CODAP stays exposed until CODAP-1772 moves it onto the fixed CFM.
**Options considered**:
- A) Describe the fix and the markup-injection risk, with no working repro link or production URL.
- B) Full detail, including the production repro link.
- C) No mention of a security issue.

**Decision**: A (Doug, 2026-11-25). The specs, commit messages and PR describe the mechanism and the fix; Kirk's repro link and payload stay in Jira.

## Self-Review

Roles: Security Engineer, Senior Engineer, QA Engineer (test writer), Product Manager, Downstream (CODAP-1772), WCAG Accessibility Expert. Each finding below was checked against the code before being written; all are fixed in place.

### QA Engineer

#### RESOLVED: R14 claimed every guarding test fails on master
The non-string test passes on master, since `innerHTML` coerced an `Error` to its string (confirmed with the throwaway build: 7 of 9 new checks fail on master, the non-string and null-message ones pass). R14 now says what that test guards instead.

---

### Product Manager

#### RESOLVED: R6 said layout is unchanged while R10 and R11 change two messages' alignment
The Copy Error and Concord Cloud messages carried inline `text-align: left` and an `<ol>`; as text they are centered with typed-in numbers. R6 and R10 now say so. Both are rare paths (local storage refusing a copy, the retired Concord Cloud provider).

---

### Senior Engineer

#### RESOLVED: newlines in existing messages start to show
`pre-line` turns a `\n` already in a message into a line break. Three translated dialog strings end in `\n`, and CODAP's uncaught-error alert can quote a multi-line `error.message`. Measured in Chromium that a trailing newline adds no height; recorded in Technical Notes. No requirement change.

---

### Checked, no finding

- **Security:** the dialog title is already a text child (`ModalDialogView` renders it in a `<span>`); the only other HTML write in `src/code` is `autolaunch.ts`'s constant loading text. `<br onerror=...>` does not match the `<br>` rule, so it shows as text.
- **Downstream (CODAP-1772):** CODAP v3's alert messages (`errorDialog`, undo/redo exceptions, invalid web address, image export) hold no markup or entities, so CODAP needs no source change.
- **Accessibility:** the message stays a text node in the same container; focus order and the modal's labelling are unchanged.

## Self-Review Round 1

Roles: Spec Consistency, Downstream (CFM-25), Test Writer (mutation), Security Engineer, Senior Engineer, Outward Wording. The plan was rebuilt on master from the code blocks in implementation.md (they apply cleanly; Jest 247 passing, tsc and lint clean, no console output) and reverted. 3 findings: 2 fixed in place, 1 settled by Doug.

### Downstream (CFM-25)

#### RESOLVED: CFM-27 and CFM-25 both edit `src/code/client.ts`
The story was meant to change different files from CFM-25. CFM-25's placeholder step adds an import near line 30 and a `providerList` entry near line 172 of `client.ts`; this plan's second step rewrites `saveCopiedFile` near line 806. Checked: CFM-25's `client.ts` hunk applies cleanly on top of this plan, so the branches merge in either order without conflict. The Copy Error message lives only in `client.ts`, so R10 cannot be met without touching it.
**Options considered**:
- A) Accept the shared file: the hunks are far apart and verified not to conflict.
- B) Drop R10 from CFM-27 and leave the Copy Error alert showing its tags as text until a later change.
- C) Move the Copy Error text into a new module imported by `client.ts` (still edits `client.ts`, so it does not help).

**Decision**: A (Doug, 2026-11-25). The shared file is accepted; the hunks are far apart and merge cleanly in either order.

---

### Outward Wording

#### RESOLVED: the specs cited a private notes path and an internal decision log
Background and Out of Scope pointed at a local notes file and an internal decision log by number, neither of which a reviewer of this public repo can open. They now state the decision itself (own branch and PR, no early patch, Doug, 2026-11-25) and where the design came from.

---

### Spec Consistency

#### RESOLVED: Technical Notes listed only the dialogs' tests
The plan also changes `client.test.ts` and adds `dialog-message-sources.test.tsx` and `document-store-provider.test.ts`. The file list now names them, and Out of Scope no longer says CFM-25 changes different files.

---

### Checked, no finding

- **Test Writer:** reverting `deprecationMessage` alone fails both notice tests; reverting the Copy Error text alone fails its test; the 7 guarding view and source tests fail on master (unchanged from stage 7).
- **Security Engineer:** an object `err` passed to `client.alert` shows `[object Object]` both before and after, so no message loses content.
- **Senior Engineer:** CFM's Cypress checks read `.alert-dialog-message` with `contain` on plain sentences, which a text child still satisfies.
