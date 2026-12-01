# Implementation Plan: Alert and Confirm Dialogs Show Their Messages as Text

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-27
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Two commits on a branch off master. No dependency or lockfile changes. The whole plan was built in the worktree, measured, and reverted; the code below is what was run.

| Step | Jest on its own | tsc | `npm run lint` |
|---|---|---|---|
| master | 237 | clean | clean |
| Show dialog messages as text | 244 | clean | clean |
| Write CFM's own multi-line messages as text | 247 | clean | clean |

No new or changed test file prints console output.

### Show dialog messages as text

**Summary**: The security fix. One helper turns any message into display text (`String()` coercion, `<br>` to a newline), and both dialog views render its result as a text child in place of `dangerouslySetInnerHTML`. `white-space: pre-line` makes the newlines show. Covers R1 to R9, R12, R13 and the dialog and source parts of R14.

**Files affected**:
- `src/code/utils/dialog-message-text.ts` (new): the shared rule (R5).
- `src/code/views/alert-dialog-view.tsx`, `src/code/views/confirm-dialog-view.tsx`: render `dialogMessageText(message)` as a child.
- `src/style/components/alert-dialog.styl`, `src/style/components/confirm-dialog.styl`: `white-space pre-line` on the message.
- `src/code/views/alert-dialog-view.test.tsx`, `src/code/views/confirm-dialog-view.test.tsx`: the HTML test is replaced by markup-as-text, `<br>` and non-string tests.
- `src/code/views/dialog-message-sources.test.tsx` (new): the read-only and URL provider paths from the real client to the rendered alert, and the overwrite question.

**Estimated diff size**: ~125 lines (17 of them source).

`src/code/utils/dialog-message-text.ts`:

```ts
// Shown as text so markup in a document name or link can't run; <br> is honored because translated strings use it.
export const dialogMessageText = (message: unknown) => String(message ?? '').replace(/<br\s*\/?>/gi, '\n')
```

```diff
diff --git a/src/code/views/alert-dialog-view.tsx b/src/code/views/alert-dialog-view.tsx
--- a/src/code/views/alert-dialog-view.tsx
+++ b/src/code/views/alert-dialog-view.tsx
@@ -1,6 +1,7 @@
 import React, { useRef, useEffect } from 'react'
 import ModalDialogView from './modal-dialog-view'
 import tr from '../utils/translate'
+import { dialogMessageText } from '../utils/dialog-message-text'
 
 interface AlertDialogViewProps {
   title?: string
@@ -27,8 +28,9 @@ const AlertDialogView: React.FC<AlertDialogViewProps> = ({ title, message, callb
         <div
           className="alert-dialog-message"
           data-testid="cfm-dialog-alert-message"
-          dangerouslySetInnerHTML={{ __html: message }}
-        />
+        >
+          {dialogMessageText(message)}
+        </div>
         <div className="buttons">
           <button
             ref={closeButtonRef}
diff --git a/src/code/views/confirm-dialog-view.tsx b/src/code/views/confirm-dialog-view.tsx
--- a/src/code/views/confirm-dialog-view.tsx
+++ b/src/code/views/confirm-dialog-view.tsx
@@ -2,6 +2,7 @@ import React, { useRef, useEffect } from 'react'
 import classNames from 'classnames'
 import ModalDialogView from './modal-dialog-view'
 import tr from '../utils/translate'
+import { dialogMessageText } from '../utils/dialog-message-text'
 import { sanitizeMenuItemKey } from '../utils/testids'
 
 interface ConfirmDialogViewProps {
@@ -61,8 +62,9 @@ const ConfirmDialogView: React.FC<ConfirmDialogViewProps> = ({
         <div
           className="confirm-dialog-message"
           data-testid="cfm-dialog-confirm-message"
-          dangerouslySetInnerHTML={{ __html: message }}
-        />
+        >
+          {dialogMessageText(message)}
+        </div>
         <div className="buttons">
           <button
             ref={yesButtonRef}
diff --git a/src/style/components/alert-dialog.styl b/src/style/components/alert-dialog.styl
--- a/src/style/components/alert-dialog.styl
+++ b/src/style/components/alert-dialog.styl
@@ -7,6 +7,7 @@
     text-align center
     font-size 14px
     color #000
+    white-space pre-line
 
   .buttons
     float right
diff --git a/src/style/components/confirm-dialog.styl b/src/style/components/confirm-dialog.styl
--- a/src/style/components/confirm-dialog.styl
+++ b/src/style/components/confirm-dialog.styl
@@ -7,6 +7,7 @@
     text-align center
     font-size 14px
     color #000
+    white-space pre-line
 
   .buttons
     float right
```

Tests:

```diff
diff --git a/src/code/views/alert-dialog-view.test.tsx b/src/code/views/alert-dialog-view.test.tsx
--- a/src/code/views/alert-dialog-view.test.tsx
+++ b/src/code/views/alert-dialog-view.test.tsx
@@ -19,13 +19,32 @@ describe('AlertDialogView', () => {
     expect(screen.getByText('Custom Title')).toBeInTheDocument()
   })
 
-  it('should render HTML message content', () => {
+  it('shows markup in the message as text', () => {
     render(
-      <AlertDialogView message="<strong>Bold</strong> message" />
+      <AlertDialogView message={'<img src=x onerror=alert(1)> and <strong>bold</strong> &amp;'} />
     )
-    const messageDiv = document.querySelector('.alert-dialog-message')
-    expect(messageDiv).toBeInTheDocument()
-    expect(messageDiv?.innerHTML).toBe('<strong>Bold</strong> message')
+    const messageDiv = screen.getByTestId('cfm-dialog-alert-message')
+    expect(messageDiv.textContent).toBe('<img src=x onerror=alert(1)> and <strong>bold</strong> &amp;')
+    expect(messageDiv.children).toHaveLength(0)
+  })
+
+  it('turns <br> into line breaks', () => {
+    render(
+      <AlertDialogView message="First.<br><BR/>Second.<br />Third." />
+    )
+    expect(screen.getByTestId('cfm-dialog-alert-message').textContent).toBe('First.\n\nSecond.\nThird.')
+  })
+
+  it('shows a non-string message as its string form, and nothing for null', () => {
+    const { unmount } = render(
+      <AlertDialogView message={new Error('Save failed') as unknown as string} />
+    )
+    expect(screen.getByTestId('cfm-dialog-alert-message').textContent).toBe('Error: Save failed')
+    unmount()
+    render(
+      <AlertDialogView message={null as unknown as string} />
+    )
+    expect(screen.getByTestId('cfm-dialog-alert-message').textContent).toBe('')
   })
 
   it('should call close and callback when close button clicked', async () => {
diff --git a/src/code/views/confirm-dialog-view.test.tsx b/src/code/views/confirm-dialog-view.test.tsx
--- a/src/code/views/confirm-dialog-view.test.tsx
+++ b/src/code/views/confirm-dialog-view.test.tsx
@@ -34,13 +34,32 @@ describe('ConfirmDialogView', () => {
     expect(screen.getByText('Cancel')).toBeInTheDocument()
   })
 
-  it('should render HTML message content', () => {
+  it('shows markup in the message as text', () => {
     render(
-      <ConfirmDialogView message="<em>Important</em> question" />
+      <ConfirmDialogView message={'<img src=x onerror=alert(1)> and <em>important</em> &amp;'} />
     )
-    const messageDiv = document.querySelector('.confirm-dialog-message')
-    expect(messageDiv).toBeInTheDocument()
-    expect(messageDiv?.innerHTML).toBe('<em>Important</em> question')
+    const messageDiv = screen.getByTestId('cfm-dialog-confirm-message')
+    expect(messageDiv.textContent).toBe('<img src=x onerror=alert(1)> and <em>important</em> &amp;')
+    expect(messageDiv.children).toHaveLength(0)
+  })
+
+  it('turns <br> into line breaks', () => {
+    render(
+      <ConfirmDialogView message="First.<br><BR/>Second.<br />Third." />
+    )
+    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent).toBe('First.\n\nSecond.\nThird.')
+  })
+
+  it('shows a non-string message as its string form, and nothing for null', () => {
+    const { unmount } = render(
+      <ConfirmDialogView message={new Error('Save failed') as unknown as string} />
+    )
+    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent).toBe('Error: Save failed')
+    unmount()
+    render(
+      <ConfirmDialogView message={null as unknown as string} />
+    )
+    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent).toBe('')
   })
 
   it('should call callback and close when Yes clicked', async () => {
```

`src/code/views/dialog-message-sources.test.tsx`:

```tsx
import React from 'react'
import $ from 'jquery'
import { render, screen } from '@testing-library/react'
import { CloudFileManagerClient } from '../client'
import tr from '../utils/translate'
import AlertDialogView from './alert-dialog-view'
import ConfirmDialogView from './confirm-dialog-view'

jest.mock('@concord-consortium/lara-interactive-api')

const kMarkup = '<img src=x onerror=alert(1)>'

// Runs a client action whose document fails to load, then renders the alert it raised.
const renderAlertFrom = async (providers: any[], action: (client: CloudFileManagerClient) => void) => {
  const ajax = jest.spyOn($, 'ajax').mockImplementation((options: any) => options.error())
  const client = new CloudFileManagerClient()
  client.setAppOptions({ providers })
  const alertDialog = jest.spyOn((client as any)._ui, 'alertDialog').mockImplementation(() => undefined)
  action(client)
  await new Promise(resolve => setTimeout(resolve))
  ajax.mockRestore()
  expect(alertDialog).toHaveBeenCalledTimes(1)
  const [message] = alertDialog.mock.calls[0] as [string]
  render(<AlertDialogView message={message} />)
  return screen.getByTestId('cfm-dialog-alert-message')
}

describe('dialog messages that quote a document name or link', () => {
  it("shows a read-only document's name as text when it fails to load", async () => {
    const providers = [{
      name: 'readOnly', urlDisplayName: 'examples',
      json: [{ name: kMarkup, url: 'https://example.org/missing.json' }]
    }]
    const messageDiv = await renderAlertFrom(providers, client => client.openProviderFile('examples', kMarkup))
    expect(messageDiv.textContent).toBe(`Unable to load '${kMarkup}'`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  it('shows a link as text when the URL provider fails to load it', async () => {
    const link = `https://example.org/${kMarkup}`
    const messageDiv = await renderAlertFrom([], client => client.openUrlFile(link))
    expect(messageDiv.textContent).toBe(`Unable to load document from '${link}'`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  it('shows a document name as text in the overwrite question', () => {
    render(<ConfirmDialogView message={tr('~FILE_DIALOG.OVERWRITE_CONFIRM', { filename: kMarkup })} />)
    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent)
      .toBe(`Are you sure you want to overwrite ${kMarkup}?`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })
})
```

**Measured**: with this step's tests on master's source, 7 fail (markup and `<br>` in each dialog, the read-only path, the URL path, the overwrite question) and the two non-string tests pass, as R14 expects; dropping the helper's `String()` makes them throw `Objects are not valid as a React child`. Until the next step, the Copy Error and Concord Cloud messages show their tags as text.

---

### Write CFM's own multi-line messages as text

**Summary**: Rewrites the two CFM messages that were built as HTML (R10, R11), and tests them. The deprecation message now runs its two `tr()` calls, which the old template never did.

**Files affected**:
- `src/code/client.ts`: `saveCopiedFile`'s Copy Error message.
- `src/code/providers/document-store-provider.ts`: `deprecationMessage()`.
- `src/code/client.test.ts`: a `saveCopiedFile` test.
- `src/code/providers/document-store-provider.test.ts` (new): the notice in the confirm (`fileOpened`) and the alert (`onProviderTabSelected`).

**Estimated diff size**: ~80 lines.

```diff
diff --git a/src/code/client.ts b/src/code/client.ts
--- a/src/code/client.ts
+++ b/src/code/client.ts
@@ -804,24 +804,11 @@ class CloudFileManagerClient {
       window.localStorage.setItem(`${prefix}${maxCopyNumber}`, value)
       return (typeof callback === 'function' ? callback(null, maxCopyNumber) : undefined)
     } catch (e) {
-      // CODAP style overrides
-      const divStyle = "text-align: left"
-      const paragraphStyle = "margin: 10px 0;"
-      const listStyle = "margin: 10px 10px 10px 30px; padding: 0;"
-
-      const message = `
-      <div style="${divStyle}">
-        <p style="${paragraphStyle}">The document is either too large to copy within the app, or your browser does not allow local storage.</p>
-
-        <p style="${paragraphStyle}">To copy this file you must duplicate it outside the app using these steps:</p>
-
-        <ol style="${listStyle}">
-          <li>Save the document.</li>
-          <li>Duplicate it using Google Drive or your local file system.</li>
-          <li>Open or import the newly duplicated document.</li>
-        </ol>
-      </div>
-      `
+      const message = [
+        "The document is either too large to copy within the app, or your browser does not allow local storage.",
+        "To copy this file you must duplicate it outside the app using these steps:",
+        "1. Save the document.\n2. Duplicate it using Google Drive or your local file system.\n3. Open or import the newly duplicated document."
+      ].join("\n\n")
       return this.alert(message, "Copy Error")
     }
   }
diff --git a/src/code/providers/document-store-provider.ts b/src/code/providers/document-store-provider.ts
--- a/src/code/providers/document-store-provider.ts
+++ b/src/code/providers/document-store-provider.ts
@@ -267,18 +267,7 @@ class DocumentStoreProvider extends ProviderInterface {
 
 
   deprecationMessage() {
-    return `\
-<div style="text-align: left">
-  <p style="margin: 10px 0;">
-    <strong>
-      tr('~CONCORD_CLOUD_DEPRECATION.SHUT_DOWN_MESSAGE')}
-    </strong>
-  </p>
-  <p style="margin: 10px 0;">
-    tr('~CONCORD_CLOUD_DEPRECATION.PLEASE_SAVE_ELSEWHERE')}
-  </p>
-</div>\
-`
+    return `${tr('~CONCORD_CLOUD_DEPRECATION.SHUT_DOWN_MESSAGE')}\n\n${tr('~CONCORD_CLOUD_DEPRECATION.PLEASE_SAVE_ELSEWHERE')}`
   }
 
   onProviderTabSelected(capability: ECapabilities) {
```

Tests:

```diff
diff --git a/src/code/client.test.ts b/src/code/client.test.ts
--- a/src/code/client.test.ts
+++ b/src/code/client.test.ts
@@ -239,6 +239,22 @@ describe("CloudFileManagerClient", () => {
     })
   })
 
+  describe("saveCopiedFile", () => {
+    test("explains a failed copy in plain text with numbered steps", () => {
+      const client = new CloudFileManagerClient()
+      const alert = jest.spyOn(client, "alert").mockImplementation(() => undefined)
+      const setItem = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full") })
+      client.saveCopiedFile("{}", "Doc", jest.fn())
+      setItem.mockRestore()
+      expect(alert).toHaveBeenCalledTimes(1)
+      const [message, title] = alert.mock.calls[0]
+      expect(title).toBe("Copy Error")
+      expect(message).toContain("local storage.\n\nTo copy this file")
+      expect(message).toContain("steps:\n\n1. Save the document.\n2. Duplicate it")
+      expect(message).not.toMatch(/[<>]/)
+    })
+  })
+
   describe("getCurrentUrl", () => {
     let location: Location
     let client: CloudFileManagerClient
```

`src/code/providers/document-store-provider.test.ts`:

```ts
import { CloudFileManagerClient } from '../client'
import DocumentStoreProvider from './document-store-provider'
import { CloudMetadata, ECapabilities } from './provider-interface'

jest.mock('@concord-consortium/lara-interactive-api')

const kNotice = 'The Concord Cloud has been shut down!\n\nPlease save your documents to another location.'

describe('DocumentStoreProvider deprecation notice', () => {
  it('shows its two translated sentences as text in the confirm after a document opens', () => {
    const client = new CloudFileManagerClient()
    const confirmDialog = jest.spyOn(client, 'confirmDialog').mockImplementation(() => undefined)
    const provider = new DocumentStoreProvider({ deprecationPhase: 3 }, client)
    provider.fileOpened({}, new CloudMetadata({ name: 'Doc', type: CloudMetadata.File }))
    expect(confirmDialog).toHaveBeenCalledTimes(1)
    expect(confirmDialog.mock.calls[0][0].message).toBe(kNotice)
  })

  it('shows the same text in the alert when its Save tab is selected', () => {
    const client = new CloudFileManagerClient()
    const alert = jest.spyOn(client, 'alert').mockImplementation(() => undefined)
    const provider = new DocumentStoreProvider({ deprecationPhase: 3 }, client)
    provider.onProviderTabSelected(ECapabilities.save)
    expect(alert).toHaveBeenCalledWith(kNotice, 'Concord Cloud Alert')
  })
})
```

**Measured**: with this step's tests on the first step's source, all 3 fail (the Copy Error message holds tags; the notice is the broken template).

## By-hand check

Jest does not load the Stylus files, so no unit test fails if `white-space pre-line` is dropped; the `<br>` tests check the text, not the layout. Before the PR goes up, build the demo (`npm run build`), serve `dist/`, and check in a browser:

- On `examples/all-providers.html`, a `#file=` link to the `examples` provider whose document name is an `img` tag with an `onerror` handler that sets a global marker (encode `=` as `%3D` inside the name) shows the name as text in `Unable to load '...'`, and the marker stays unset.
- In the console, `CloudFileManager.client.confirm('A<br>B', () => {})` shows two lines.
- With `Storage.prototype.setItem` made to throw, `CloudFileManager.client.saveCopiedFile('{}', 'Doc', () => {})` shows the Copy Error paragraphs and numbered steps on separate lines.

All three were run against this plan during speccing (Chromium).

## Open Questions

### RESOLVED: Judgment call: the dialog change before the message rewrites
**Context**: Either order leaves the commit between them with a cosmetic flaw: dialogs first shows the two messages' tags as text; messages first collapses their `\n` to spaces under `innerHTML`.
**Options considered**:
- A) Dialogs first, then the messages.
- B) Messages first, then the dialogs.
- C) One commit.

**Decision**: A. The security fix stands alone and is the commit a reviewer reads first; the flaw lasts one commit on rare paths. C would mix the fix with unrelated message text.

### RESOLVED: Judgment call: the helper lives in `utils/`, not in one of the views
**Context**: R5 needs one rule for both dialogs.
**Options considered**:
- A) `src/code/utils/dialog-message-text.ts`, imported by both views.
- B) Export it from `alert-dialog-view.tsx` and import it in the confirm view.

**Decision**: A. Neither dialog owns the rule, and `utils/` already holds small shared helpers (`testids.ts`, `is-string.ts`).

### RESOLVED: Judgment call: test the overwrite question through `tr` and the view, not through the file dialog
**Context**: R9's overwrite question is raised by `FileDialogTab` and by Google Drive's picker, both of which need a provider list and dialog state to drive.
**Options considered**:
- A) Render `ConfirmDialogView` with `tr('~FILE_DIALOG.OVERWRITE_CONFIRM', { filename })`, the exact message both callers build.
- B) Drive `FileDialogTab` to an overwrite.

**Decision**: A. The vulnerable step is the translation's raw substitution reaching the view, which A exercises; B adds a large harness for no extra coverage of this change.


## Self-Review

Roles: Commit Reviewer, Test Writer (mutation), Senior Engineer, Security Engineer, Downstream (CODAP-1772), Operator. The plan was built in the worktree for the checks and reverted. Each finding was checked against the code before being written; both are fixed in place.

### Test Writer

#### RESOLVED: nothing automated guards `white-space: pre-line`
Removing it from either `.styl` file leaves Jest green, since Jest does not load Stylus. Added a By-hand check section with the three browser checks that were run while speccing.

---

### Commit Reviewer

#### RESOLVED: the first step's size estimate was high
Measured: 17 source lines plus about 105 test lines, so ~125, not ~150. Fixed.

---

### Checked, no finding

- **Commit Reviewer:** each step compiles, lints and passes Jest on its own (table above); the second step's tests fail on the first step's source, and the first step's guarding tests fail on master.
- **Test Writer:** the `<br>` tests use `<br>`, `<BR/>` and `<br />`, so dropping the regex's `i` flag or `\s*` fails them; the markup tests assert both the exact text and no child element; the `&amp;` input is passed as a JS string, because a JSX attribute string would decode it to `&` first (found while building the tests).
- **Senior Engineer:** the new test files mock `@concord-consortium/lara-interactive-api` as `client.test.ts` does, so creating a client prints nothing; `tsconfig.json` includes test files, so `tsc` checks them.
- **Security Engineer:** after the plan, `src/code` has no `dangerouslySetInnerHTML`; the one `.html()` call (`autolaunch.ts`) writes a constant.
- **Downstream (CODAP-1772):** CODAP v3 imports CFM's `app.css` and has no rule for `.alert-dialog-message` or `.confirm-dialog-message`; its UI-notification code reads dialog labels with `textContent`, which still works on a text child.
- **Operator:** no version, dependency or lockfile change; the release that carries this is CODAP-1772's (see the requirements' Release note).

## Self-Review Round 2

Roles: Test Writer, QA Engineer, Downstream (CODAP main), Senior Engineer, WCAG Accessibility Expert. The plan was rebuilt on master from this file's code blocks and the demo built from it, then reverted. 1 finding, fixed in place, 0 OPEN.

### Test Writer

#### RESOLVED: the notice test passed `'save' as any` where an enum exists
`onProviderTabSelected` takes `ECapabilities`, an enum whose `save` member is `'save'`. The cast would let a renamed capability compile and silently test nothing; the test now passes `ECapabilities.save`. Rerun: both notice tests pass, tsc and lint clean.

---

### Checked, no finding

- **QA Engineer:** the delete question (R9), which has no unit test, was checked through the real file dialog in the built demo: a local-storage document whose name is an `img` tag with an `onerror` handler showed `Are you sure you want to delete <img ...>.json?` as text, then `<img ...>.json was deleted` as text, with no child element and the handler never run.
- **Downstream (CODAP main):** CODAP's main branch, which now includes CODAP-1758, still calls only `client.alert`, never `confirm`, and none of those messages carries `<` or `&` in any of its language files. It still pins `~2.3.2`.
- **Senior Engineer:** `AppView` passes confirm parameters through `_.merge`; checked that an `Error` message survives the merge as the same object, so R4's string form is still shown.
- **WCAG Accessibility Expert:** the message is not wired to `aria-describedby` before or after this change; the dialog's accessible name stays its title. Not in scope.

## Self-Review Round 3

Roles: Spec Consistency, Test Writer (mutation), Release Engineer, Product Manager, Commit Reviewer. The plan was rebuilt on master from this file's code blocks for the checks, then reverted. No findings; both specs stand as written.

### Checked, no finding

- **Test Writer:** each step-2 mutation was run on its own. Reverting only `deprecationMessage` fails the 2 notice tests; reverting only the Copy Error text fails its 1 test; removing only the helper's `<br>` mapping fails the 2 `<br>` tests.
- **Release Engineer:** `build:library` compiles `src/code` with `tsconfig-lib.json`, which excludes `**/*.test.*`, so the new helper ships in `dist/cjs` and `dist/esm` and the three test files do not.
- **Spec Consistency:** the language files are pulled from and pushed to POEditor (`strings:pull`, `strings:push`), as the `<br>` judgment call says. CFM-27's Jira text is unchanged since the spec was written.
- **Product Manager:** no alert or confirm caller passes a link or any tag other than `<br>`, the case Jira's fix options raised for an HTML opt-in.
