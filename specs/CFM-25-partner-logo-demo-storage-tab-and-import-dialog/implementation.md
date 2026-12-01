# Implementation Plan: Second Logo, Placeholder Storage Tab and Import Dialog Option

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-25
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Six commits off master. The code below was built in this worktree, run and then removed while writing this plan: with every step applied, the full Jest suite passed (268 tests), `npm run lint` and `npx tsc --noEmit` were clean, and `npm run build` succeeded. The demo page was checked in a browser (see the demo step). 
Run commands with Node 20 (CI's version). No dependency changes; only the release step touches `package.json` and `package-lock.json`, in a commit of its own.

The alert and confirm dialogs' HTML rendering is CFM-27, its own branch and pull request (decision 53); the alert design worked out here is in `codap-whitelabel/cfm-27-notes.md`. Nothing in this plan depends on it.

---

### Read-only provider: never load a link as a script

**Summary**: R14, and R16 for the read-only list. `jsonp: false` on all three loads, a test for each with three kinds of callback link, and a test that the Open dialog shows a markup label, names and description as text.

**Files affected**:
- `src/code/providers/readonly-provider.ts`: `jsonp: false` on the document, `src` list and folder loads.
- `src/code/providers/readonly-provider.test.tsx` (new): 10 tests.

**Estimated diff size**: ~70 lines.

```diff
--- a/src/code/providers/readonly-provider.ts
+++ b/src/code/providers/readonly-provider.ts
@@ -60,4 +60,5 @@ class ReadOnlyProvider extends ProviderInterface {
         $.ajax({
           dataType: 'json',
+          jsonp: false,
           url: metadata.url,
           success(data) {
@@ -144,4 +145,5 @@ class ReadOnlyProvider extends ProviderInterface {
       return $.ajax({
         dataType: 'json',
+        jsonp: false,
         url: this.options.src,
         success: iResponse => {
@@ -203,4 +205,5 @@ class ReadOnlyProvider extends ProviderInterface {
                 return $.ajax({
                   dataType: 'json',
+                  jsonp: false,
                   url: iItem.url,
                   success: iResponse => {
```

The test registers a jQuery prefilter that records each request after jQuery's own prefilters (so after any JSONP rewrite) and aborts it before a transport loads anything. That catches the same-origin case, which runs by XHR and adds no `<script>` element. The nine load tests fail on master and pass with the change; the Open dialog test passes on both, guarding the React rendering R16 asks about.

```tsx
import React from 'react'
import { render, screen } from '@testing-library/react'
import $ from 'jquery'
import { CloudFileManagerClient } from '../client'
import ProviderTabbedDialog from '../views/provider-tabbed-dialog-view'
import { CloudMetadata } from './provider-interface'
import ReadOnlyProvider from './readonly-provider'

const kMarkup = '<img src=x onerror=alert(1)>'

interface ISentRequest {
  url: string
  dataTypes: string[]
}

// Records each request after jQuery's prefilters have run (so after any JSONP rewrite),
// then aborts it before a transport can load anything.
let sentRequests: ISentRequest[] = []
$.ajaxPrefilter((options: any, originalOptions: any, jqXHR: { abort: () => void }) => {
  sentRequests.push({ url: options.url, dataTypes: [...options.dataTypes] })
  jqXHR.abort()
})

const createProvider = (options: Record<string, unknown>) =>
  new ReadOnlyProvider(options as any, {} as CloudFileManagerClient)

const sentAsJson = (url: string) => [{ url, dataTypes: ['json'] }]

describe('ReadOnlyProvider', () => {
  beforeEach(() => {
    sentRequests = []
  })

  describe('never loads a link as a script', () => {
    const callbackLinks = [
      ['cross-origin =?', 'https://example.org/list.json?callback=?'],
      ['cross-origin ??', 'https://example.org/list.json??'],
      ['same-origin =?', '/list.json?callback=?']
    ]

    it.each(callbackLinks)('loads the src list (%s) as JSON', (_label, link) => {
      createProvider({ src: link }).list(null as any, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })

    it.each(callbackLinks)('loads a folder (%s) as JSON', (_label, link) => {
      createProvider({ json: [{ name: 'folder', type: 'folder', url: link }] }).list(null as any, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })

    it.each(callbackLinks)('loads a document (%s) as JSON', (_label, link) => {
      const metadata = new CloudMetadata({ name: 'doc', type: CloudMetadata.File, url: link })
      createProvider({ json: [] }).load(metadata, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })
  })

  it('shows markup in its label, names and descriptions as text in the Open dialog', async () => {
    const provider = createProvider({
      displayName: kMarkup,
      json: [
        { name: kMarkup, description: `Description ${kMarkup}`, content: '{}' },
        { name: `Folder ${kMarkup}`, type: 'folder', children: [] }
      ]
    })
    const client = { state: { availableProviders: [provider] }, alert: jest.fn(), confirm: jest.fn() }
    render(<ProviderTabbedDialog dialog={{ action: 'openFile', title: 'Open' }} close={jest.fn()} client={client as any} />)
    expect(screen.getByRole('tab', { name: kMarkup })).toBeInTheDocument()
    const documentItem = await screen.findByRole('option', { name: kMarkup })
    expect(documentItem).toHaveAttribute('title', `Description ${kMarkup}`)
    expect(screen.getByRole('option', { name: `Folder ${kMarkup}` })).toBeInTheDocument()
    expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
  })
})
```

---

### Second logo in the menu bar

**Summary**: R1 to R5 and the logo half of R15. A sibling `<img>` after the About button, rendered only with a `url`, removed on a load error, sized by CSS.

**Files affected**:
- `src/code/app-options.ts`: `CFMSecondaryLogo` and `CFMAppOptions.secondaryLogo`.
- `src/code/views/menu-bar-view.tsx`: the image and a `secondaryLogoFailed` state.
- `src/style/components/menu-bar.styl`: `.secondary-logo` limits (35px high from `menu-bar-height - 16px`, 200px wide).
- `src/code/views/menu-bar-view.test.tsx`: six test cases (five tests, one run twice).

**Estimated diff size**: ~90 lines.

```diff
--- a/src/code/app-options.ts
+++ b/src/code/app-options.ts
@@ export type ContentSaveFilterFn = (clientContent: CloudContent) => any
 export type ContentSaveFilterFn = (clientContent: CloudContent) => any
 
+export interface CFMSecondaryLogo {
+  url: string
+  // announced by screen readers; an empty string makes the image decorative
+  alt: string
+}
+
 export interface CFMHashParams {
@@ export interface CFMAppOptions {
   appFocusRingIcon?: string
+  // a second logo shown in the menu bar after the app's About button, outside it;
+  // not focusable and hidden if it fails to load
+  secondaryLogo?: CFMSecondaryLogo
   appBuildNum?: string
```

```diff
--- a/src/code/views/menu-bar-view.tsx
+++ b/src/code/views/menu-bar-view.tsx
@@ -1,4 +1,4 @@
 import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
-import { CFMUIMenuOptions } from '../app-options'
+import { CFMSecondaryLogo, CFMUIMenuOptions } from '../app-options'
 import tr, { getCurrentLanguage, getSpecialLangFontClassName } from '../utils/translate'
 import DropdownView from './dropdown-view'
@@ -17,4 +17,5 @@ interface MenuBarProps {
       appName?: string
       appFocusRingIcon?: string
+      secondaryLogo?: CFMSecondaryLogo
       ui: {
         menuBar?: {
@@ -77,4 +78,5 @@ const MenuBar: React.FC<MenuBarProps> = ({
   const [filename, setFilename] = useState(() => getFilename(propFilename))
   const [editableFilename, setEditableFilename] = useState(() => getFilename(propFilename))
+  const [secondaryLogoFailed, setSecondaryLogoFailed] = useState(false)
   const [initialEditableFilename] = useState(() => getFilename(propFilename))
 
@@ -367,4 +369,5 @@ const MenuBar: React.FC<MenuBarProps> = ({
   const currentLang = getCurrentLanguage()
   const langClass = getSpecialLangFontClassName(currentLang)
+  const { secondaryLogo } = client.appOptions
   // Note: authorized() is typed as void but actually returns a boolean when called without a callback
   const providerAny = provider as any
@@ -432,4 +435,13 @@ const MenuBar: React.FC<MenuBarProps> = ({
           )}
         </button>
+        {secondaryLogo?.url && !secondaryLogoFailed && (
+          <img
+            className="secondary-logo"
+            data-testid="cfm-menu-bar-secondary-logo"
+            src={secondaryLogo.url}
+            alt={secondaryLogo.alt}
+            onError={() => setSecondaryLogoFailed(true)}
+          />
+        )}
         {options.info && (
           <span className="menu-bar-info" data-testid="cfm-menu-bar-info">{options.info}</span>
```

```diff
--- a/src/style/components/menu-bar.styl
+++ b/src/style/components/menu-bar.styl
@@ -198,4 +198,10 @@
         &:focus-visible .logo-focus-ring
           display block
+    .secondary-logo
+      display block
+      flex-shrink 0
+      max-height menu-bar-height - 16px
+      max-width 200px
+      margin-left 8px
     .menu-bar-info
       white-space nowrap
```

The tests check: placement after and outside the About button, whose accessible name stays "About CODAP"; not focusable and not a toolbar item (the last `[data-toolbar-item]` is still the About button); markup alt text kept literally with no `img[src="x"]` created; removed after `fireEvent.error`; and the center area holding only the About button without the option or with an empty `url`.

```diff
--- a/src/code/views/menu-bar-view.test.tsx
+++ b/src/code/views/menu-bar-view.test.tsx
@@ -10,4 +10,5 @@ const MenuBarView = MenuBarViewComponent as unknown as React.ComponentType<{
       appName?: string
       appFocusRingIcon?: string
+      secondaryLogo?: { url: string, alt: string }
       ui: {
         menuBar?: {
@@ -744,4 +745,58 @@ describe('MenuBarView', () => {
   })
 
+  describe('secondary logo', () => {
+    const kMarkup = '<img src=x onerror=alert(1)>'
+    const renderWithSecondaryLogo = (secondaryLogo?: { url: string, alt: string }) => render(
+      <MenuBarView
+        client={createMockClient({
+          appOptions: { appIcon: '/test-icon.png', appName: 'CODAP', secondaryLogo, ui: { menuBar: {} } }
+        })}
+        options={createMockOptions()}
+        items={createMockItems()}
+        filename="test-doc"
+      />
+    )
+
+    it('renders after the About button, outside it, with its own alt text', () => {
+      renderWithSecondaryLogo({ url: '/partner.png', alt: 'Example Partner' })
+      const aboutButton = screen.getByTestId('cfm-menu-bar-app-button')
+      const logo = screen.getByRole('img', { name: 'Example Partner' })
+      expect(logo).toHaveAttribute('src', '/partner.png')
+      expect(aboutButton.nextElementSibling).toBe(logo)
+      expect(aboutButton).not.toContainElement(logo)
+      expect(aboutButton).toHaveAccessibleName('About CODAP')
+    })
+
+    it('is not focusable and is not a toolbar item', () => {
+      renderWithSecondaryLogo({ url: '/partner.png', alt: 'Example Partner' })
+      const logo = screen.getByTestId('cfm-menu-bar-secondary-logo')
+      expect(logo).not.toHaveAttribute('tabindex')
+      expect(logo).not.toHaveAttribute('data-toolbar-item')
+      const items = screen.getByRole('toolbar').querySelectorAll('[data-toolbar-item]')
+      expect(items[items.length - 1]).toBe(screen.getByTestId('cfm-menu-bar-app-button'))
+    })
+
+    it('shows markup in its alt text as text', () => {
+      renderWithSecondaryLogo({ url: '/partner.png', alt: kMarkup })
+      expect(screen.getByTestId('cfm-menu-bar-secondary-logo')).toHaveAttribute('alt', kMarkup)
+      expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
+    })
+
+    it('is hidden when it fails to load', () => {
+      renderWithSecondaryLogo({ url: '/missing.png', alt: 'Example Partner' })
+      fireEvent.error(screen.getByTestId('cfm-menu-bar-secondary-logo'))
+      expect(screen.queryByTestId('cfm-menu-bar-secondary-logo')).not.toBeInTheDocument()
+    })
+
+    it.each([
+      ['without the option', undefined],
+      ['with an empty url', { url: '', alt: 'Example Partner' }]
+    ])('adds nothing to the menu bar %s', (_label, secondaryLogo) => {
+      renderWithSecondaryLogo(secondaryLogo)
+      const center = document.querySelector('.menu-bar-center') as HTMLElement
+      expect(Array.from(center.children)).toEqual([screen.getByTestId('cfm-menu-bar-app-button')])
+    })
+  })
+
   it('should register UI listener on mount', () => {
     const mockListen = jest.fn()
```

---

### Placeholder storage provider

**Summary**: R6 to R11 and the label half of R15. A provider registered in `providerList`, a tab view with the message and a Cancel button, and two English strings.

**Files affected**:
- `src/code/providers/placeholder-storage-provider.ts` (new).
- `src/code/views/placeholder-storage-tab-view.tsx` (new).
- `src/code/client.ts`: import it and add it to `providerList` after `LocalFileProvider`.
- `src/code/utils/lang/en-US-master.json`, then `npm run strings:build` to regenerate `src/code/utils/lang/en-US.json`; commit both.
- `src/style/components/file-dialog.styl`: message spacing.
- `src/code/providers/placeholder-storage-provider.test.tsx` (new): 12 tests.

**Estimated diff size**: ~190 lines.

```ts
import { createReactFactory } from '../create-react-factory'
import tr from '../utils/translate'
import { CFMBaseProviderOptions } from '../app-options'
import { ECapabilities, ProviderInterface, ProviderOpenCallback } from './provider-interface'
import placeholderStorageTabView from '../views/placeholder-storage-tab-view'

const PlaceholderStorageTab = createReactFactory(placeholderStorageTabView)

// Shows a tab named for storage the app doesn't connect to (such as a partner's platform in a
// demo) in the Open, Save and export dialogs. It never stores, opens or exports anything, and
// its capabilities are never 'auto' and exclude resave, so it is never an autosave target.
class PlaceholderStorageProvider extends ProviderInterface {
  public static Name = 'placeholderStorage'

  constructor(options: CFMBaseProviderOptions) {
    super({
      name: PlaceholderStorageProvider.Name,
      displayName: options?.displayName || tr('~PROVIDER.PLACEHOLDER_STORAGE'),
      capabilities: {
        save: true,
        resave: false,
        "export": true,
        load: false,
        list: true,
        remove: false,
        rename: false,
        close: false
      }
    })
  }

  filterTabComponent(capability: ECapabilities) {
    const showsTab = [ECapabilities.list, ECapabilities.save, ECapabilities["export"]].includes(capability)
    return showsTab ? PlaceholderStorageTab : null
  }

  openSaved(openSavedParams: any, callback: ProviderOpenCallback) {
    callback(tr('~ALERT.NO_PROVIDER'))
  }
}

export default PlaceholderStorageProvider
```

```tsx
import React from 'react'
import tr from '../utils/translate'
import { ProviderInterface } from '../providers/provider-interface'

interface PlaceholderStorageTabProps {
  provider: ProviderInterface
  close: () => void
}

const PlaceholderStorageTab: React.FC<PlaceholderStorageTabProps> = ({ provider, close }) => {
  return (
    <div className="dialogTab placeholderStorage" data-testid="cfm-placeholder-storage-panel">
      <p className="placeholder-storage-message" data-testid="cfm-placeholder-storage-message">
        {tr('~PLACEHOLDER_STORAGE.MESSAGE', { label: tr(provider.displayName ?? '') })}
      </p>
      <div className="buttons">
        <button
          className="cancel"
          data-testid="cfm-placeholder-storage-cancel-button"
          onClick={close}
        >
          {tr('~FILE_DIALOG.CANCEL')}
        </button>
      </div>
    </div>
  )
}

export default PlaceholderStorageTab
```

```diff
--- a/src/code/client.ts
+++ b/src/code/client.ts
@@ -28,4 +28,5 @@ import S3ShareProvider  from './providers/s3-share-provider'
 import S3Provider  from './providers/s3-provider'
 import LocalFileProvider  from './providers/local-file-provider'
+import PlaceholderStorageProvider from './providers/placeholder-storage-provider'
 import PostMessageProvider  from './providers/post-message-provider'
 import URLProvider  from './providers/url-provider'
@@ -171,4 +172,5 @@ class CloudFileManagerClient {
       DocumentStoreProvider,
       LocalFileProvider,
+      PlaceholderStorageProvider,
       PostMessageProvider,
       S3Provider,
```

```diff
--- a/src/code/utils/lang/en-US-master.json
+++ b/src/code/utils/lang/en-US-master.json
@@ -50,4 +50,5 @@
   "~PROVIDER.DOCUMENT_STORE": "Concord Cloud",
   "~PROVIDER.LOCAL_FILE": "Local File",
+  "~PROVIDER.PLACEHOLDER_STORAGE": "Placeholder Storage",
 
   "~FILE_STATUS.SAVING": "Saving...",
@@ -128,4 +129,6 @@
   "~LOCAL_FILE_DIALOG.MULTIPLE_FILES_DROPPED": "Sorry, you can't drop more than one file.",
 
+  "~PLACEHOLDER_STORAGE.MESSAGE": "Files saved to %{label} would appear here. Saving isn't available in this demo.",
+
   "~IMPORT.LOCAL_FILE": "Local File",
   "~IMPORT.URL": "URL",
```

```diff
--- a/src/style/components/file-dialog.styl
+++ b/src/style/components/file-dialog.styl
@@ -139,2 +139,8 @@
       button
         margin-bottom 10px
+
+.placeholderStorage
+  .placeholder-storage-message
+    margin 20px 0
+    font-size 14px
+    line-height 1.5
```

The test covers: turned on by name with its label and no "Unknown provider" alert; the default label; `autoProvider` returns nothing for every capability and `shouldAutoSave()` is false with a dirty document whose provider is the placeholder; `openProviderFile('placeholderStorage', ...)` calls CFM's alert with the "no provider" text and never `window.alert`; in the Open, Save, Save As and export dialogs (and for the `createCopy` action, which the dialog maps to `save` though nothing opens it) the tab, message, a single Cancel button that calls `close`, and no text box; absent from the select-provider dialog; its place in the providers order; and a markup label shown as text in the tab and the message.

```tsx
import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { CloudFileManagerClient } from '../client'
import ProviderTabbedDialog from '../views/provider-tabbed-dialog-view'
import LocalFileProvider from './local-file-provider'
import { CloudMetadata, ECapabilities } from './provider-interface'
import PlaceholderStorageProvider from './placeholder-storage-provider'

jest.mock('@concord-consortium/lara-interactive-api')

const kLabel = 'Example Science Online'
const kMarkup = '<img src=x onerror=alert(1)>'
const message = (label: string) => `Files saved to ${label} would appear here. Saving isn't available in this demo.`

const createClient = (providers: any[]) => {
  const client = new CloudFileManagerClient()
  const alert = jest.spyOn(client, 'alert').mockImplementation(() => undefined)
  client.setAppOptions({ providers })
  return { client, alert }
}

const renderDialog = (action: string, providers: any[], close = jest.fn()) => {
  const client = { state: { availableProviders: providers }, alert: jest.fn(), confirm: jest.fn() }
  render(<ProviderTabbedDialog dialog={{ action, title: 'Title' }} close={close} client={client} />)
  return close
}

describe('PlaceholderStorageProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is turned on by name, with its label, and no "Unknown provider" alert', () => {
    const { client, alert } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    expect(alert).not.toHaveBeenCalled()
    expect(client.state.availableProviders).toHaveLength(1)
    expect(client.state.availableProviders[0]).toBeInstanceOf(PlaceholderStorageProvider)
    expect(client.state.availableProviders[0].displayName).toBe(kLabel)
  })

  it('is labeled "Placeholder Storage" without a displayName', () => {
    const { client } = createClient(['placeholderStorage'])
    expect(client.state.availableProviders[0].displayName).toBe('Placeholder Storage')
  })

  it('is never chosen automatically and is never an autosave target', () => {
    const { client } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    const provider = client.state.availableProviders[0]
    for (const capability of Object.values(ECapabilities)) {
      expect(client.autoProvider(capability)).toBeUndefined()
    }
    client.state.metadata = new CloudMetadata({ name: 'doc', type: CloudMetadata.File, provider })
    client.state.dirty = true
    expect(client.shouldAutoSave()).toBeFalsy()
  })

  it('answers a #file= link with CFM\'s "no provider" message', () => {
    const windowAlert = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    const { client, alert } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    client.openProviderFile('placeholderStorage', 'Mammals')
    expect(windowAlert).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledWith(
      'Could not open the specified document because an appropriate provider is not available.', expect.any(Function))
  })

  describe('its tab', () => {
    const provider = () => new PlaceholderStorageProvider({ displayName: kLabel })

    it.each(['openFile', 'saveFile', 'saveFileAs', 'createCopy', 'saveSecondaryFileAs'])(
      'shows the label and message, and only a Cancel button, in the %s dialog', action => {
        const close = renderDialog(action, [provider()])
        expect(screen.getByRole('tab', { name: kLabel })).toBeInTheDocument()
        const panel = screen.getByTestId('cfm-placeholder-storage-panel')
        expect(within(panel).getByTestId('cfm-placeholder-storage-message')).toHaveTextContent(message(kLabel))
        const buttons = within(panel).getAllByRole('button')
        expect(buttons).toHaveLength(1)
        expect(buttons[0]).toHaveTextContent('Cancel')
        expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument()
        fireEvent.click(buttons[0])
        expect(close).toHaveBeenCalled()
      })

    it('is not shown in the select-provider dialog', () => {
      renderDialog('selectProvider', [provider()])
      expect(screen.queryAllByRole('tab')).toHaveLength(0)
    })

    it('takes its place in the order of the providers option', () => {
      const localFile = new LocalFileProvider({}, {} as CloudFileManagerClient)
      renderDialog('openFile', [localFile, provider()])
      expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Local File', kLabel])
    })

    it('shows markup in its label as text', () => {
      const markupProvider = new PlaceholderStorageProvider({ displayName: kMarkup })
      renderDialog('openFile', [markupProvider])
      expect(screen.getByRole('tab', { name: kMarkup })).toBeInTheDocument()
      expect(screen.getByTestId('cfm-placeholder-storage-message')).toHaveTextContent(message(kMarkup))
      expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
    })
  })
})
```

---

### Import dialog option to leave out the local-file tab

**Summary**: R12 and R13. `app-view.tsx` already passes the real client to the dialog, so the dialog reads `client.appOptions.ui.importDialog` itself and filters its tab list; no other file changes.

**Files affected**:
- `src/code/app-options.ts`: `CFMImportDialogSettings` and `CFMUIOptions.importDialog`.
- `src/code/views/import-tabbed-dialog-view.tsx`: the option's type on the `client` prop and the filter.
- `src/code/views/import-tabbed-dialog-view.test.tsx` (new): three tests.

**Estimated diff size**: ~45 lines.

```diff
--- a/src/code/app-options.ts
+++ b/src/code/app-options.ts
@@ export interface CFMShareDialogSettings {
 }
 
+export interface CFMImportDialogSettings {
+  // leaves out the local-file tab, so the dialog has only the URL tab
+  hideLocalFile?: boolean
+}
+
 export interface CFMUIMenuOptions {
@@ export interface CFMUIOptions extends CFMUIMenuOptions {
   shareDialog?: CFMShareDialogSettings
+  importDialog?: CFMImportDialogSettings
   clientToolBarPosition?: "top" | "left"
```

```diff
--- a/src/code/views/import-tabbed-dialog-view.tsx
+++ b/src/code/views/import-tabbed-dialog-view.tsx
@@ -6,4 +6,5 @@ import LocalFileTab from './local-file-tab-list-view'
 import UrlTab from './url-tab-view'
 import { CloudMetadata } from '../providers/provider-interface'
+import { CFMImportDialogSettings } from '../app-options'
 
 interface ImportTabbedDialogProps {
@@ -14,4 +15,9 @@ interface ImportTabbedDialogProps {
   client: {
     alert: (message: string) => void
+    appOptions?: {
+      ui?: {
+        importDialog?: CFMImportDialogSettings
+      }
+    }
   }
 }
@@ -40,5 +46,6 @@ const ImportTabbedDialog: React.FC<ImportTabbedDialogProps> = ({ dialog, close,
   }
 
-  const tabs = [
+  const hideLocalFile = client.appOptions?.ui?.importDialog?.hideLocalFile
+  const allTabs = [
     TabbedPanel.Tab({
       label: tr("~IMPORT.LOCAL_FILE"),
@@ -65,4 +72,5 @@ const ImportTabbedDialog: React.FC<ImportTabbedDialogProps> = ({ dialog, close,
     })
   ]
+  const tabs = hideLocalFile ? allTabs.filter(tab => tab.key !== 'local-file') : allTabs
 
   return (
```

```tsx
import React from 'react'
import { render, screen } from '@testing-library/react'
import { CFMImportDialogSettings } from '../app-options'
import ImportTabbedDialog from './import-tabbed-dialog-view'

const renderImportDialog = (importDialog?: CFMImportDialogSettings) => {
  const client = { alert: jest.fn(), appOptions: { ui: { importDialog } } }
  render(<ImportTabbedDialog dialog={{ callback: jest.fn() }} close={jest.fn()} client={client} />)
}

describe('ImportTabbedDialog', () => {
  it.each([
    ['without the option', undefined],
    ['with hideLocalFile false', { hideLocalFile: false }]
  ])('has the local-file tab first and the URL tab %s', (_label, importDialog) => {
    renderImportDialog(importDialog)
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Local File', 'URL'])
    expect(screen.getByRole('tab', { name: 'Local File' })).toHaveAttribute('aria-selected', 'true')
  })

  it('has only the URL tab, selected, with hideLocalFile', () => {
    renderImportDialog({ hideLocalFile: true })
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['URL'])
    expect(screen.getByRole('tab', { name: 'URL' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('cfm-local-file-load-panel')).not.toBeInTheDocument()
  })
})
```

---

### Demo page and docs

**Summary**: R19 and R20. One example page with all three options and menu items for Import and Export, linked from the examples index; the README's option listing and `doc/providers.md`.

**Files affected**:
- `src/assets/examples/secondary-logo-and-placeholder-storage.html` (new).
- `src/assets/examples/index.html`: link.
- `readme.md`: `CFMImportDialogSettings`, `importDialog`, `CFMSecondaryLogo`, `secondaryLogo`.
- `doc/providers.md`: `placeholderStorage` in the list and a section.

**Estimated diff size**: ~65 lines.

```html
<html>
  <head>
    <script src="../js/globals.js"></script>
    <script src="../js/app.js"></script>
    <link rel="stylesheet" href="../css/app.css">
    <title>Examples: Second Logo, Placeholder Storage and Import Without Local File</title>
  </head>
  <body>
    <div id="wrapper">
    </div>
    <script>
      var options = {
        app: "example-app/index.html",
        mimeType: "text/plain",
        appName: "CFM_Demo",
        appIcon: "../img/concord-logo.png",
        secondaryLogo: { url: "../img/google-drive-logo.png", alt: "Example Partner" },
        providers: [
          { name: "placeholderStorage", displayName: "Example Science Online" },
          "localStorage"
        ],
        ui: {
          menu: CloudFileManager.DefaultMenu,
          importDialog: { hideLocalFile: true }
        }
      };
      CloudFileManager.createFrame(options, "wrapper", function (event) {
        if (event.type == 'connected') {
          var client = event.data.client;
          client.insertMenuItemAfter('openFileDialog', {"name": "Import data...", action: client.importDataDialog.bind(client)});
          client.insertMenuItemAfter('openFileDialog', {"name": "Export data...", action: function () {
            client.saveSecondaryFileAsDialog("a,b\n1,2\n", "csv", "text/csv", function () {});
          }});
        }
      });
    </script>
  </body>
</html>
```

```diff
--- a/src/assets/examples/index.html
+++ b/src/assets/examples/index.html
@@ -38,4 +38,5 @@
       <li><a href="codap3-local-file.html">CODAP v3 local file saves</a></li>
       <li><a href="local-json-save.html">Local JSON Save (iOS Test)</a></li>
+      <li><a href="secondary-logo-and-placeholder-storage.html">Second logo, placeholder storage and Import without local file</a></li>
     </ul>
   </body>
```

```diff
--- a/readme.md
+++ b/readme.md
@@ -172,4 +172,9 @@ export interface CFMShareDialogSettings {
 }
 
+export interface CFMImportDialogSettings {
+  // leaves out the local-file tab, so the dialog has only the URL tab
+  hideLocalFile?: boolean
+}
+
 export interface CFMUIOptions {
   menuBar?: CFMMenuBarOptions
@@ -188,4 +193,5 @@ export interface CFMUIOptions {
   confirmCloseIfDirty?: boolean
   shareDialog?: CFMShareDialogSettings
+  importDialog?: CFMImportDialogSettings
 }
 
@@ -200,4 +206,10 @@ export interface CFMHashParams {
 }
 
+export interface CFMSecondaryLogo {
+  url: string
+  // announced by screen readers; an empty string makes the image decorative
+  alt: string
+}
+
 export interface CFMAppOptions {
   // seconds (or milliseconds if > 1000), auto-save disabled by default
@@ -205,4 +217,7 @@ export interface CFMAppOptions {
   appName?: string
   appVersion?: string
+  // a second logo shown in the menu bar after the app's About button, outside it;
+  // not focusable and hidden if it fails to load
+  secondaryLogo?: CFMSecondaryLogo
   appBuildNum?: string
   // If appOrMenuElemId is set and usingIframe is true, then the CFM presents
```

```diff
--- a/doc/providers.md
+++ b/doc/providers.md
@@ -7,4 +7,5 @@ Available provider names:
 - localFile
 - localStorage
+- placeholderStorage
 - postMessage
 - readOnly
@@ -38,3 +39,11 @@ This provider will be added to the list of providers configured by the client if
 This provider only supports the export capability. This export capability is only enabled if the url param `saveSecondaryFileViaPostMessage` is set. So adding this provider to the CFM config will have no effect if the the URL parameter is not also set. 
 
+## placeholderStorage
+A stand-in for storage the app doesn't connect to, such as a partner's platform in a demo. Turn it on with an entry in the client's providers, where `displayName` names the storage (without it the tab is labeled "Placeholder Storage"):
+```js
+{ name: "placeholderStorage", displayName: "Example Science Online" }
+```
+
+Its tab appears in the Open, Save, Save As and export dialogs, at its place in the providers list. The tab says "Files saved to `<displayName>` would appear here. Saving isn't available in this demo." and has only a Cancel button. It never stores, opens or exports anything and is never an autosave target. A `#file=placeholderStorage:<name>` link shows the usual "no provider" message.
+
 ## TODO: add info on each of the other providers
\ No newline at end of file
```

Checked on the built page (`npm run build`, served from `dist/`): the second logo sat after the About button at 35px high with the menu bar still 51px; Open, Save As and export showed "Example Science Online" first and selected, the full message, and only a Cancel button; Import showed only the URL tab, selected.

---

### Prerelease version

**Summary**: R18. A version-only commit, `Release v2.4.0-pre.0`, in the form of master's `Release v2.3.2`: `npm version 2.4.0-pre.0 --no-git-tag-version` changes exactly the three version lines in `package.json` and `package-lock.json` (checked). It is the last commit on the branch, after review.

**Files affected**:
- `package.json`, `package-lock.json`: version.

**Estimated diff size**: 6 lines.

After the pull request merges, Doug tags the merge commit `v2.4.0-pre.0` and pushes the tag, as every earlier release and prerelease is tagged (`v2.3.2` is on the merge of its release pull request); CI's `s3-deploy` job then deploys `version/v2.4.0-pre.0/`. He publishes from that commit: `npm run publish:npm:next:preview` (dry run), then `npm run publish:npm:next`, then `npm view @concord-consortium/cloud-file-manager dist-tags` shows `next: 2.4.0-pre.0` and `latest` unchanged. The minor version marks new options; the final release (CODAP-1772's, decisions 47 and 53) can still be 2.4.0.

## Open Questions

<!-- Implementation-focused questions only. Requirements questions go in requirements.md. -->

### RESOLVED: Judgment call: filter the Import dialog's tabs or build them conditionally?
**Options considered**:
- A) Keep the existing array and filter out the `local-file` key.
- B) Pull each tab into a constant and choose the list.

**Decision**: A. B re-indents both tabs (a 60-line diff for a 2-line change); A is a 9-line diff and keeps the tab definitions where they were.

### RESOLVED: Judgment call: version number for the prerelease
**Options considered**:
- A) `2.4.0-pre.0`.
- B) `2.3.3-pre.0`.

**Decision**: A. The release adds options, which is a minor version; prereleases here have been `<minor>.0-pre.N` (`2.1.0-pre.N`, `2.3.0-pre.0`).

### RESOLVED: Judgment call: version commit in this pull request or a release pull request?
**Options considered**:
- A) The last commit of CFM-25's pull request.
- B) A separate release pull request, as `Release v2.3.2` came through `release-2.3.2`.

**Decision**: A. CFM-25 owns the prerelease (Jira, R18), and CODAP-1762 waits on it; a second pull request adds a review round for a three-line change. B remains open to Doug when he merges.

## Self-Review

Roles: Commit Reviewer, Test Writer, Security Engineer, Release Engineer, WCAG Accessibility Expert, Downstream Implementer (CODAP-1762, CODAP-1763). Each item was checked by rebuilding the plan in the worktree.

### Commit Reviewer

#### RESOLVED: Do the steps stand alone, in order?
Applied cumulatively on master, each step passed `npx tsc --noEmit` and the full Jest suite: 237 tests on master, then 247 (read-only), 253 (second logo), 265 (placeholder), 268 (Import) and 268 (demo and docs, no tests), with lint and the build clean at the end (re-measured after the alert step moved to CFM-27). The second-logo and Import steps touch different hunks of `app-options.ts`, and the second-logo step was checked with only its own hunks. No change needed.

### Test Writer

#### RESOLVED: The second-logo test count was wrong
The step said five tests; the `it.each` runs one test twice, so the suite gains six. Fixed the wording.

### Release Engineer

#### RESOLVED: The prerelease wasn't going to be tagged
Every release and prerelease in the repo is tagged (14 `-pre.` tags, `v2.3.2` on its release merge), and the tag is what deploys a `version/<tag>/` build. The release step now has Doug tag and push `v2.4.0-pre.0` before publishing.

### Self-review round 2 (2026-11-25)

Roles: Test Writer, Senior Engineer, Spec Consistency, Downstream Implementer (CODAP-1762), Security Engineer. The plan was rebuilt in the worktree for the checks, then reverted.

#### RESOLVED: The placeholder provider kept fields it never read
It stored `options` and `client` in private fields that nothing uses. Its constructor now takes only `options` (`setAppOptions` still passes the client, which it ignores), the `CloudFileManagerClient` import is gone, and its tests construct it without a client. tsc, lint and its 12 tests pass.

Checked with no change needed: CODAP's menu-bar styles (`.codap-menu-bar`) don't target `img` or `.menu-bar-center`, so the second logo gets only CFM's sizing; the spec uses "settings", not "flags", throughout (decision 52).

### Self-review round 3 (2026-11-25)

Findings are in requirements.md's Self-Review. For this plan: the placeholder step's test description and the `doc/providers.md` text no longer name a Make a copy dialog. No code changed by that round.

### Alert step moved to CFM-27 (2026-11-25)

Decision 53 gives the dialogs' HTML rendering to CFM-27. The alert step, its tests and the line-break judgment call moved to `codap-whitelabel/cfm-27-notes.md`. The five remaining steps were rebuilt and re-measured in order (counts above), and the demo page was rechecked in a browser: the second logo at 35px in a 51px bar; the placeholder tab first and selected in Open, Save As and export with only a Cancel button; Import with only the URL tab.

### Self-review round 4 (2026-11-25)

Findings are in requirements.md's Self-Review. For this plan: the release step names CODAP-1772 for the final release. No code changed, so the counts above stand.
