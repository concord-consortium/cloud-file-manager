# Second Logo, Placeholder Storage Tab and Import Dialog Option

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-25
**Repo**: https://github.com/concord-consortium/cloud-file-manager
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

Adds three opt-in options to CFM (a second header logo, a placeholder storage tab in the Open, Save and export dialogs, and hiding the Import dialog's local-file tab), stops the read-only provider loading a link as a script, and publishes a CFM prerelease that CODAP can pin. Apps that set none of the options see no change.

## Project Owner Overview

Partner-branded CODAP shows a partner's logo beside CODAP's, can hide storage options a partner's students shouldn't use, and can show a stand-in tab named for the partner's own platform so a demo still has a place to "open" and "save". CODAP's header, file dialogs and Import dialog are drawn by cloud-file-manager (CFM), so CODAP can only do these things once CFM offers them as options. This story adds those options to CFM in a generic form (other Concord apps use CFM too) and publishes a prerelease that CODAP-1762 and CODAP-1763 build on.

Because anyone with a portal login can author a partner config, and the config's text and document list flow into CFM, CFM must treat that text as plain text and must never load a document list as a script. Checking this turned up an existing markup-injection risk that is wider than partner configs: CFM's alert and confirm dialogs render their messages as HTML. That is its own fix, CFM-27, scheduled beside this story (decision 53).

## Background

The stream's decisions (`codap-whitelabel/decisions.md`) settle the shape:

- Decision 14 and 46: the header logo is a CFM option, `secondaryLogo: { url, alt }`, drawn next to the About button and outside it, because the About button's `aria-label` hides any alt text inside it.
- Decision 17, 37 and 46: a placeholder storage provider, `placeholderStorage`, shows a tab named for the partner's platform in the Open and Save dialogs and in the export dialog, with the message from decision 30. It is demo only and never stores anything.
- Decision 47 and 53: this story ends at a CFM prerelease on the `next` dist-tag, pinned exactly by CODAP-1762. The final CFM release and CODAP's move to it come after the stories, as CODAP-1772.

The code checked for this spec (master, 2.3.2):

- **Header**: `src/code/views/menu-bar-view.tsx` renders the About button (`data-testid="cfm-menu-bar-app-button"`, `data-toolbar-item`) containing `<img className="app-logo" src={appIcon} alt="">` and, when `appFocusRingIcon` is set, an `aria-hidden` focus-ring image. The button's `aria-label` is "About <appName>". The toolbar's roving focus moves only between `[data-toolbar-item]` elements.
- **Providers**: `client.ts` `setAppOptions` builds providers from `appOptions.providers` (strings, or objects with `name` plus per-provider settings). A name not in its `providerList` and without `createProvider` alerts "Unknown provider". Providers are fixed at init; `setProviderOptions` is broken (it spreads `newOptions` as a key) and is not used by this work.
- **Dialog tabs**: `provider-tabbed-dialog-view.tsx` shows a provider's tab when the provider has the dialog's capability (`list` for Open; `save` for Save and Save As; `export` for the export dialog). It also maps a `createCopy` action to `save`, but nothing opens that dialog: `ui.ts` `_showProviderDialog` is called only for `openFile`, `saveFile`, `saveFileAs` and `saveSecondaryFileAs`, and File > Make a copy (`client.createCopy`) copies through local storage into a new tab with no dialog. The view uses `filterTabComponent(capability, default)` to pick the tab's component, as `local-file-provider.ts` does. Tab labels are `tr(provider.displayName)`, rendered as React text.
- **Autosave**: `shouldAutoSave` requires the current document's provider to have `resave`; `autoProvider` returns only a provider whose capability is `'auto'`. A provider with `resave: false` and no `'auto'` capability is never an autosave target and never chosen without a dialog.
- **Import dialog**: `import-tabbed-dialog-view.tsx` always builds a local-file tab and a URL tab, and takes no options.
- **Read-only provider**: `readonly-provider.ts` loads documents, the `src` list and folders by `url` with `$.ajax({ dataType: 'json' })`. jQuery 3.7.1's `"json jsonp"` prefilter turns a link containing `=?` (before `&` or the end) or `??` into a JSONP request. A throwaway Jest test confirmed all three loads then add a cross-origin `<script src=...>` to the page, and that `jsonp: false` stops it.
- **Dialogs render HTML**: `alert-dialog-view.tsx` and `confirm-dialog-view.tsx` render the message with `dangerouslySetInnerHTML`, and the read-only provider's error messages include the document's name (`Unable to load '<name>'`) and its label, so markup in a partner document's name could reach the alert. CODAP drops partner text containing `<` or `>` (R-X-39). Rendering dialog messages as text is CFM-27; the design worked out here is in `codap-whitelabel/cfm-27-notes.md`.
- **Translation**: `tr(key, vars)` substitutes `%{name}` with the given value as plain text and falls back to English, then to the key itself, so an untranslated label shows as written.

## Requirements

Ids in brackets are the stream's (`codap-whitelabel/requirements.md` section 3.5).

### Second logo [R-CFM25-1, R-X-26]

- **R1.** An app option `secondaryLogo: { url: string, alt: string }` (top-level `CFMAppOptions`, beside `appIcon`) shows an image in the menu bar's center area, immediately after the About button, as a sibling of it (never inside it).
- **R2.** The image's `alt` is the option's `alt`, so a screen reader announces it (an empty `alt` makes it decorative, as HTML defines). It is not focusable, has no click action, and is not a toolbar item: keyboard order through the toolbar and the About button's label are exactly as without the option.
- **R3.** The image fits the menu bar: it is never taller than the menu bar's inner height (51px less 8px padding top and bottom, so 35px; CODAP's menu bar is also 51px), no wider than 200px, and keeps its aspect ratio, so a large image can't change the menu bar's height or push other controls out of place.
- **R4.** If the image fails to load, it is hidden, rather than leaving a broken-image icon beside the app's logo.
- **R5.** Without `secondaryLogo` (or with no `url`), the menu bar's markup is unchanged.

### Placeholder storage tab [R-CFM25-2, R-CFM25-3]

- **R6.** A new provider named `placeholderStorage` is turned on by an entry in `providers`: `{ name: "placeholderStorage", displayName: "<label>" }`. It works without the app adding anything else (no `createProvider`, no "Unknown provider" alert).
- **R7.** Its tab appears in the Open dialog, in the Save and Save As dialogs, and in the export dialog used for CSV and image exports, at the position of its entry in `providers`, labeled with `displayName`.
- **R8.** The tab shows the message "Files saved to <label> would appear here. Saving isn't available in this demo." with `<label>` the provider's `displayName`, and a Cancel button that closes the dialog. It has no file list, filename field, Open, Save or Export button.
- **R9.** The message is a translatable string (`%{label}` substituted). This story adds the English text; other languages fall back to English until translated.
- **R10.** Nothing is ever saved to, opened from or exported to it: it never becomes the current document's provider, autosave never targets it, it is never chosen automatically, and a `#file=placeholderStorage:<name>` link shows CFM's existing "no provider" message rather than a browser alert or an error.
- **R11.** With no `displayName`, the tab is labeled "Placeholder Storage" (a new translatable string) and the message uses that label.

### Import dialog [R-CFM25-4]

- **R12.** The app option `ui.importDialog: { hideLocalFile: true }` (a `CFMImportDialogSettings` beside `ui.shareDialog`) hides the Import dialog's local-file tab, leaving only the URL tab, selected.
- **R13.** Without the option, the Import dialog has both tabs, in today's order, local file first.

### Safety [R-CFM25-6, R-X-21]

- **R14.** The read-only provider never loads a document, the `src` list or a folder as a script, whatever its link, cross-origin or same-origin: a link containing `=?` or `??` is requested as plain JSON, with the link unchanged.

### Plain text [R-CFM25-9, R-X-33]

- **R15.** The second logo's alt text, the placeholder tab's label (as tab label and inside the message), and the read-only provider's label, document and folder names and descriptions are shown as plain text wherever CFM shows them: tab labels, the file list and the description tooltip. Markup in any of them shows literally and nothing runs. (Error alerts are CFM-27's.)
- **R16.** Tests put `<img src=x onerror=alert(1)>` (the string CODAP's staging markup copy uses) in each value R15 lists and check it shows literally and runs nothing, including the Open dialog's tab label, file list and description tooltip for a read-only list.

### No change for other apps [R-CFM25-5, R-X-30]

- **R17.** An app that sets none of the new options sees no change in the header, the Open, Save, Save As, export and Import dialogs, or autosave. CFM's existing tests pass unchanged.

### Prerelease, demo and docs [R-CFM25-7]

- **R18.** A CFM prerelease containing all of the above is published to npm with the `next` dist-tag, leaving `latest` where it is, so CODAP-1762 can pin that exact version. Its version follows the repo's prerelease form (`<version>-pre.<n>`). Doug runs the publish (it needs his npm credentials) after the pull request merges. The final release, and CODAP's move to it, come after the stories as CODAP-1772 (decisions 47 and 53).
- **R19.** CFM's demo pages show each new option, so the project team and the reviewer can check them without CODAP: one page with `secondaryLogo`, `placeholderStorage` and the Import option set.
- **R20.** The README's option listing (`CFMAppOptions`, `CFMUIOptions`) shows `secondaryLogo` and the Import option, and `doc/providers.md` lists `placeholderStorage` with a short section on what it does and that it never stores anything.

## Technical Notes

- Files: `src/code/app-options.ts` (option types), `src/code/views/menu-bar-view.tsx` and `src/style/components/menu-bar.styl` (second logo), a new provider and tab view under `src/code/providers/` and `src/code/views/`, `src/code/client.ts` (`providerList`), `src/code/views/import-tabbed-dialog-view.tsx` (`app-view.tsx` already passes it the client, with `appOptions`), `src/code/providers/readonly-provider.ts`, `src/code/utils/lang/en-US-master.json` and `en-US.json`, `src/assets/examples/`, `readme.md`, `doc/providers.md`.
- New English strings go in `en-US-master.json` (comments allowed) and reach `en-US.json` through `npm run strings:build`; both files are committed. Other languages come from POEditor (`strings:push`, `strings:pull`), which needs an API token.
- The placeholder provider's capabilities are `list`, `save` and `export` set to `true` (never `'auto'`), everything else `false`; `resave: false` keeps it out of `shouldAutoSave`. `filterTabComponent` returns the placeholder tab for those three and `null` for anything else, so the unused select-provider dialog never shows it.
- `openProviderFile` calls `provider.openSaved` without checking `canOpenSaved`, and the base class's `openSaved` raises a browser `alert("openSaved not implemented ...")`. The placeholder provider must answer `openSaved` itself (R10).
- jQuery's `jsonp: false` disables the JSONP prefilter for both the `=?` substitution and the `??` form (`jsonProp = s.jsonp !== false && ...`). Same-origin JSONP doesn't add a `<script>` element (jQuery evaluates the response instead), so a test that only looks for `<script>` elements misses that case; R14's test checks the request goes out as JSON with its link unchanged.
- Checked in throwaway code before planning (all deleted): a dialog with one tab (the Import dialog with the local-file tab left out) renders and selects it; a provider with `list`, `save` and `export` whose `filterTabComponent` returns a component shows its tab, with a markup label as text, in the Open, Save As and export dialogs (and for the unused `createCopy` action) and not in the select-provider dialog; in the built demo's menu bar, a 400 by 300 image capped at 35px high kept the bar at 51px, and an image that failed to load fired `onerror`.
- The read-only provider's `jsonCallback` branch passes `this.options.json` instead of the `json` it was given; no Concord app uses `jsonCallback` (CODAP passes `json` or `src`), so it is left alone.
- npm's `latest` and `next` both point at 2.3.2 (checked 2026-11-25), so publishing the prerelease to `next` leaves `latest` users on 2.3.2. Earlier prereleases are `2.1.0-pre.N` and `2.3.0-pre.0`.

## Out of Scope

- Changing what the placeholder tab says, or any real partner storage (decision 10).
- Validating the logo URL or the document list: CODAP-1758 validates partner values before passing them.
- Scaling options beyond fitting the menu bar, and truncating long labels.
- The final CFM release and CODAP's move to it (CODAP-1772; decisions 47 and 53), and changing CODAP.
- The alert and confirm dialogs' HTML rendering: CFM-27, with CODAP-1772 moving CODAP onto the release that contains it (decision 53). The alert design, callers audit and tests worked out for this spec are in `codap-whitelabel/cfm-27-notes.md`.
- The `jsonCallback` bug.
- `setProviderOptions`.
- Pushing the new strings to POEditor and pulling translations; the strings show in English until that is done.

## Open Questions

<!-- Requirements-focused questions only (scope, acceptance criteria, business rules).
     Implementation questions go in implementation.md. -->

### RESOLVED: What is the Import dialog option called?
**Context**: Decision 46 named `secondaryLogo` and `placeholderStorage` but not this one, and CODAP-1763 passes it, so the name is a contract between the two stories.
**Options considered**:
- A) `ui.importDialog: { hideLocalFile: true }`, grouped under `ui` like the existing `ui.shareDialog` settings, leaving room for other Import dialog settings.
- B) A top-level `hideImportLocalFile: true`, beside `hideMenuBar`.
- C) Infer it: leave out the local-file tab when `localFile` isn't in `providers`. Rejected: apps that list providers without `localFile` today would lose the tab, which breaks R17.

**Decision**: A (Doug, 2026-11-25): `ui.importDialog: { hideLocalFile: true }`.

### RESOLVED: How are markup-carrying alerts fixed?
**Context**: The read-only provider's alerts carry document names, and the alert renders HTML. Other providers' messages reach the same alert, so the risk is wider than partner configs.
**Options considered**:
- A) CFM-25 escapes the read-only and URL providers' messages.
- B) CFM-25 makes the alert dialog render text, for every provider at once.
- C) A separate security story fixes the alert and confirm dialogs.

**Decision**: C (Doug, 2026-11-25, decision 53). A was chosen first and B replaced it; then Kirk Swenson filed CFM-27 (both dialogs) and CODAP-1772, and CFM-25 dropped its alert step. CFM-25 keeps `jsonp: false` and the read-only list's plain-text test. The alert design moved to `codap-whitelabel/cfm-27-notes.md`.

### RESOLVED: Low confidence: does same-origin JSONP really run without a `<script>` element?
**Context**: R14 and Technical Notes claim a same-origin `=?` link is fetched by XHR and evaluated, so a `<script>`-only test would miss it.
**Options considered**:
- A) Run it and keep the claim if it holds.
- B) Drop the claim and test only the cross-origin case.

**Decision**: A, and it holds. A throwaway Jest test: `$.ajax({ dataType: 'json', url: '/x.json?cb=?' })` went out by XHR as `/x.json?cb=jQuery371..._<n>` with data types `script, json` and added no `<script>` element; with `jsonp: false` it went out as `/y.json?cb=?` with data type `json`. So R16's test checks the request's link and data type, not only the page's `<script>` elements.

### RESOLVED: Low confidence: does a `#file=placeholderStorage:<name>` link really raise a browser alert?
**Context**: R10 rests on reading `openProviderFile` and the base `openSaved`.
**Options considered**:
- A) Run it with a minimal provider and keep R10 if it holds.
- B) Drop the `#file=` part of R10.

**Decision**: A, and it holds. A throwaway Jest test registered a bare `placeholderStorage` provider and called `client.openProviderFile('placeholderStorage', 'foo')`: the browser's `window.alert` got "openSaved not implemented for placeholderStorage provider" and CFM's own alert got nothing.

### RESOLVED: Judgment call: where does the second logo sit, and what happens when it fails to load?
**Options considered**:
- A) After the About button, hidden on a failed load, fitted to the menu bar.
- B) Before the About button, or a broken-image icon left in place.

**Decision**: A. "Next to the app's logo" in Jira and decision 14 doesn't say which side; after it reads as "CODAP, with partner" and leaves the app's own logo where users already find it. A broken-image icon beside the app logo looks like a fault in the app, and the two stories' trimmed scope dropped the per-app failure option, so CFM hides it. Fitting to the menu bar is what R17's "no change for others" needs for the header to stay one height.

### RESOLVED: Judgment call: does the placeholder tab have a Cancel button?
**Options considered**:
- A) The message plus a Cancel button, as the local-file tab has.
- B) The message only.

**Decision**: A. Jira says "no Save or Open button"; every other tab has a Cancel button, and keyboard users expect one in the tab panel, not only the dialog's close icon.

### RESOLVED: Judgment call: does the placeholder tab also appear in Save As?
**Options considered**:
- A) Yes, in every dialog keyed on the `save` capability.
- B) Only Open, Save and export, which would need a dialog-specific rule in `provider-tabbed-dialog-view.tsx`.

**Decision**: A. Save As is a Save dialog to a user, and hiding Google Drive and local files would otherwise leave it empty.

## Self-Review

Initial review roles: Senior Engineer, Security Engineer, WCAG Accessibility Expert, QA Engineer, Downstream Implementer (CODAP-1762 and CODAP-1763), Release Engineer. Rounds 1 to 3 added Spec Consistency, Test Writer (mutation), Product Manager. Each item was checked against the code, and the plan rebuilt where needed. Items about the alert step, which moved to CFM-27, are left out here.

#### RESOLVED: The new options and provider would be undocumented
`readme.md`'s option listing and `doc/providers.md`'s provider list are where app developers look, and neither would mention them. Added R20.

#### RESOLVED: The string files and the publish step were unstated
`en-US.json` is generated from `en-US-master.json` by `npm run strings:build`, and POEditor needs an API token; the npm publish needs Doug's credentials. Technical Notes and R18 now say so, and POEditor is out of scope.

#### RESOLVED: R2 didn't say what an empty `alt` does
An empty `alt` makes the image decorative, which is the correct HTML meaning; R2 now says so. CODAP requires alt text (R-X-26), so it won't send one.

#### RESOLVED: R3's "the app logo's area" couldn't be measured
`.app-logo` has no set size; the menu bar is 51px (`menu-bar-height`) with 8px padding, and CODAP's `.codap-menu-bar` is also 51px. R3 now gives the 35px limit.

#### RESOLVED: There is no Make a copy dialog (round 3)
R7, R17, the Background and the plan's `doc/providers.md` text said the placeholder tab appears in a Make a copy dialog. Nothing opens one: `ui.ts` `_showProviderDialog` is called only for Open, Save, Save As and export, and File > Make a copy (`client.createCopy`) saves the copy to local storage and opens it in a new tab without a dialog. Removed the claim. The placeholder test still renders the `createCopy` action, which `provider-tabbed-dialog-view.tsx` maps to `save`, as a test of that mapping.

Checked with no change needed: each placeholder safety test fails when `resave` is true, when `save` is `'auto'`, and when `openSaved` falls back to the base class; each second-logo test fails when the `onError` handler is removed, the image is made focusable, or its alt text is emptied; no new test file prints console output; CODAP's menu-bar styles don't target `img` or `.menu-bar-center`; CODAP-1763's Import option reaches the dialog, because `setAppOptions` keeps `appOptions.ui` and `app-view.tsx` passes the client; the placeholder tab is never preselected in the Save dialog.

#### RESOLVED: The final release was still an unnamed pull request (round 4)
Decision 53 and the stream plan now make CODAP-1772 the story that moves CODAP onto the final CFM release. The Background, R18 and Out of Scope called it "a separate pull request" with no story; they now name CODAP-1772.

Checked in round 4 with no change needed: each step's estimated diff size is within 10 lines of the built diff (read-only 80, second logo about 84, placeholder 182, Import 42, demo and docs 63); the alert work in `cfm-27-notes.md` (the alert view and style, the Copy Error and Concord Cloud callers) shares no file hunk with this plan, whose only `client.ts` change is the `providerList` entry and its import, so CFM-27's alert half and this branch should merge in either order; CFM-27's confirm half isn't designed yet.

