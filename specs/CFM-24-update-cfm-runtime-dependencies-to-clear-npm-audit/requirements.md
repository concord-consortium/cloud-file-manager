# Update Runtime Dependencies and Replace query-string

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-24
**Repo**: https://github.com/concord-consortium/cloud-file-manager
**Implementation Spec**: [implementation.md](implementation.md)
**Status**: **In Development**

## Overview

Clears every `npm audit` finding in CFM's runtime dependencies by updating lodash, the AWS SDK's XML builder and nanoid within their existing ranges and by replacing `query-string` with the browser's own `URL` and `URLSearchParams`, and clears the development-tool findings a plain `npm audit fix` can fix. The development tools that need major upgrades stay with CFM-28.

## Project Owner Overview

`npm audit` on CFM's master branch reports 51 vulnerabilities, 6 of them critical and 29 high. Most are in tools used only to build and test CFM, but a few are in code that ships inside CODAP and the other apps that use CFM. One of those, CFM's old `query-string` package, is also the source of all 3 high-severity findings `npm audit` reports for CODAP itself.

This story removes `query-string` entirely (the browser already does what CFM used it for), updates the other affected runtime packages to fixed versions, and applies the development-tool fixes that don't need major upgrades. Users should see no change: documents open and save as before, and the links that open a shared document in CODAP keep working. The one visible difference is a fix: an old LARA link whose CODAP address carries a document after `#` (such as `#file=examples:Mammals`) now opens that document, where today the address is garbled and CODAP ignores it. The work ships in the next full CFM release, which CODAP takes in CODAP-1772.

## Background

### Audit baseline

Measured on master (2.3.2) on 2026-11-25 with `npm audit --package-lock-only`: **51 vulnerabilities (2 low, 14 moderate, 29 high, 6 critical)**, matching the count in Jira. With `--omit=dev`, the runtime findings are:

| Package | Severity | Path | Fix |
|---|---|---|---|
| `decode-uri-component` 0.2.2 | high | `query-string` 7.1.3 | none within `query-string` 7; remove `query-string` |
| `fast-xml-parser` 5.2.5 | critical | `@aws-sdk/client-s3` > `@aws-sdk/core` > `@aws-sdk/xml-builder` 3.972.2 | `npm audit fix` (xml-builder 3.972.43, which no longer depends on it) |
| `lodash` 4.17.23 | high | direct | `npm audit fix` (4.18.1, within `^4.17.21`) |
| `nanoid` 3.3.11 | high | `@concord-consortium/lara-interactive-api` 1.12.0 | `npm audit fix` (3.3.20) |

`nanoid` is not in Jira's list; it is a runtime finding the same `npm audit fix` clears.

Checked on master by running each command in the worktree and restoring the lockfile afterwards:

- `npm audit fix` (no `--force`) changes only `package-lock.json`, not `package.json`, and leaves **27 (9 moderate, 16 high, 2 critical)**. The only runtime finding left is `decode-uri-component` through `query-string`.
- Then `npm uninstall query-string` leaves **26 (9 moderate, 15 high, 2 critical)**, and `npm audit --omit=dev` reports **0**.
- Every one of the 26 needs a major upgrade or has no fix: cypress (`@cypress/request`, `form-data`, `extract-zip`, `qs`, `uuid`), live-server (`braces`, `micromatch`, `chokidar`, `http-auth`, `source-map-resolve` and its own `decode-uri-component`), rimraf (`glob`, `minimatch`), copy-webpack-plugin (`serialize-javascript`), `@typescript-eslint/typescript-estree`, and `sync-exec` (no fix). These are CFM-28's.

The advisory database and the registry move, so these counts are a snapshot; the implementation re-measures them.

### query-string call sites

`query-string` is imported in two files:

- **`src/code/providers/interactive-api-provider.ts`**, three `queryString.parse(location.search)` calls:
  - `shouldSaveAsAttachment` reads `interactiveApi`; the value `attachment` forces every save to be an attachment.
  - `handleInitialInteractiveState` reads `documentId`, a URL the provider fetches to start a new document from a shared one. The Share dialog's Activity Player link builds it as `<CODAP>?interactiveApi&documentId=<encoded URL>`.
  - `handleUrlParams` turns the provider on when `interactiveApi` is present at all (`?interactiveApi` has no value).
- **`src/code/autolaunch/autolaunch.ts`**, the LARA autolaunch page (`autolaunch.html`), opened by LARA links of the form `autolaunch.html?documentId=<encoded URL>&server=<encoded CODAP URL>[&scaling]`. The Share dialog's `getLara` builds that form, but no tab shows it any more (the LARA tab was removed in "Removed LARA tab from sharing dialog"), so the page is reached only through links made before then that are still in authored activities:
  - `codap_v2_link` parses the `server` URL (default `https://codap.concord.org/releases/latest/`) with `parseUrl(..., {parseFragmentIdentifier: true})`, adds `documentServer=https://document-store.concord.org/` unless the URL already has one, and rebuilds it with `stringifyUrl`.
  - `launchInteractive` adds `launchFromLara=<base64 JSON>` to that URL with a second `stringifyUrl` and loads it in the iframe.

`getLara` builds the `server` value as the CODAP URL plus `?app=is` or a bare trailing `?` (`getEncodedServerUrl`), so the `server` URL in those links usually ends in a query, sometimes an empty one.

### What query-string 7.1.3 actually does here

Run against the installed 7.1.3 with a throwaway script:

- **Parse.** A key with no `=` is `null`; `key=` is `""`; a repeated key is an array; `+` decodes to a space; malformed percent-encoding is returned as written.
- **Build.** `stringifyUrl` re-parses the base URL's query, sorts every key alphabetically, and re-encodes every value with strict encoding (`a+b` becomes `a%20b`). A key-only parameter stays key-only.
- **Fragment.** With `parseFragmentIdentifier`, the fragment is decoded and then re-encoded with the same strict encoding. `#file=examples:Mammals` comes out as `#file%3Dexamples%3AMammals`, which CODAP cannot read. A fragment can reach `server` only percent-encoded as `%23` (the autolaunch page's own parameter reader stops at a raw `#`), so this is a latent defect, not one users report.

### Who reads the fragment in CODAP

CODAP has to receive the fragment unencoded. Traced on 2026-11-25:

- **The redirect.** The autolaunch default, `https://codap.concord.org/releases/latest/`, is now a redirect page. It calls `window.location.replace("/app/" + qs + window.location.hash)`, so the fragment reaches CODAP v3 at `/app/` exactly as written.
- **The reader.** CODAP v3's own source never reads `location.hash` (checked with `git grep` on CODAP's `main`). The fragment is read by the CFM bundled inside CODAP: `src/code/cloud-file-manager.tsx` builds `appOptions.hashParams` (`file`, `shared`, `copy`, `newInFolder`) with `src/code/utils/get-hash-param.ts`, and `CloudFileManagerClient.processUrlParams` in `src/code/client.ts` opens the document from them.
- **Why encoding breaks it.** `get-hash-param.ts` splits the hash on `&` and then on `=` before it decodes anything. In `file%3Dexamples%3AMammals` the whole string is the key, it never equals `file`, and the parameter is not found.
- **The check.** A throwaway Jest test set `window.location.hash` and called `getHashParam`, then was deleted:

  | Hash | Parameter | Result |
  |---|---|---|
  | `#file=examples:Mammals` | `file` | `examples:Mammals` |
  | `#file%3Dexamples%3AMammals` | `file` | `null` |
  | `#shared=abc%20def` | `shared` | `abc def` |
  | `#shared%3Dabc%20def` | `shared` | `null` |

  R6's fragment tests pin CFM-24's side: the autolaunch URL keeps `#file=examples:Mammals` unencoded.

`URLSearchParams` differs in three ways that matter here: `get` returns the first value of a repeated key, a key-only parameter is `""` rather than `null`, and `toString()` writes spaces as `+` and puts keys in insertion order.

### Release

CFM-25 bumps the version to 2.4.0-pre.0 in its last commit; it changes only the version lines at the top of `package.json` and `package-lock.json`. CFM-24's branch sits on CFM-25's branch, so its lockfile changes are made on top of that version. On CFM-25's head the baseline is unchanged: Jest 268 tests, `npm audit` 51. The final CFM release, and CODAP's move to it, are CODAP-1772. CODAP pins `~2.3.2`, so CODAP-1772 changes that range.

The two call sites reach users by different routes. The interactive API provider is in the npm library CODAP installs. The autolaunch page is not: `tsconfig-lib.json` excludes `src/code/autolaunch`, and LARA links point at the copy on `https://cloud-file-manager.concord.org/autolaunch/autolaunch.html`, which CFM's "Release Production" workflow publishes from a tagged build. So the autolaunch change reaches users when that workflow deploys the release, not when CODAP takes the npm version.

### CODAP

Measured on CODAP's `main` lockfile on 2026-11-25: 31 vulnerabilities (28 moderate, 3 high). The 3 high are `decode-uri-component` 0.2.2, CFM's `query-string` 7.1.3, and `@concord-consortium/cloud-file-manager` itself, all on the one path through CFM. CODAP's own `query-string` is 10.0.0, which has no `decode-uri-component` dependency, so once CODAP takes a CFM without `query-string`, `decode-uri-component` leaves CODAP's tree and those 3 findings go.

## Requirements

### Replace query-string

- **R1.** `query-string` is removed from `dependencies` and from the lockfile, and no CFM source file imports it. Its two call sites use the browser's `URL` and `URLSearchParams` instead; no new dependency is added.
- **R2.** The interactive API provider handles its URLs when `interactiveApi` is in the page's query with or without a value (`?interactiveApi`, `?interactiveApi=`, `?interactiveApi=true`), and does not when it is absent, as today.
- **R3.** `interactiveApi=attachment` makes every save an attachment, and any other value or no value leaves the size rule in charge, as today. When the key is repeated, the first value counts.
- **R4.** `documentId` is read as one decoded string (percent-encoding and `+` decoded, as today). A missing, key-only or empty `documentId` means no shared document, as today. When the key is repeated, the first value counts.
- **R5.** The autolaunch page's CODAP URL keeps the `server` URL exactly as given (path, every parameter in its order and encoding, and the fragment unchanged), adds `documentServer=https://document-store.concord.org/` only when the URL has no `documentServer` parameter, and then adds `launchFromLara=<base64 JSON>`, percent-encoded, replacing any `launchFromLara` the URL already has. A bare trailing `?` yields `?documentServer=...`, never `?&`.
- **R6.** Each call site has tests that fail if its parsing or building changes: R2's three forms and absence, R3's attachment value, another value and a repeated key, R4's decoding, empty and repeated cases, and R5's default server, a server with parameters, a trailing `?`, an existing `documentServer`, an existing `launchFromLara`, and a fragment.

### Update runtime dependencies within range

- **R7.** `lodash`, `@aws-sdk/xml-builder` (with `fast-xml-parser`) and `nanoid` move to fixed versions within the ranges `package.json` already allows, through the lockfile only.
- **R8.** After R1 and R7, `npm audit --omit=dev` reports no vulnerabilities.

### Development-tool findings without majors

- **R9.** The development-tool findings `npm audit fix` clears without `--force` are fixed, through the lockfile only. No `devDependencies` range changes, no `--force`, no `overrides`, and none of CFM-28's majors (cypress, copy-webpack-plugin, rimraf, typescript-eslint, live-server, sync-exec).
- **R10.** Every finding `npm audit` still reports needs a major upgrade or has no fix, and is listed for CFM-28 in the pull request.

### No change for apps and users

- **R11.** Jest, `tsc`, lint, the app build and `build:library` pass. Nothing in `dist/` (the library in `dist/cjs` and `dist/esm`, the app bundle and the autolaunch page) contains `query-string`.
- **R12.** Opening and saving documents still works from each provider (local file, Google Drive, the interactive API), and the Share dialog's Activity Player link and existing LARA autolaunch links still open the shared document in CODAP. These are checked by hand, since no automated test runs them end to end. Local file and Google Drive are checked on CFM's own demo pages (`all-providers.html`) built from the branch. The interactive API (save and reopen), the Activity Player link and an autolaunch link need a host page with a CODAP built from this CFM, so they are checked in CODAP-1772, which runs CODAP on this release; CFM-24's unit tests (R6) cover its parsing and building. The autolaunch check needs the new page, not CODAP's bump: an existing LARA link points at `https://cloud-file-manager.concord.org/autolaunch/autolaunch.html`, which serves the old query-string build until CFM's "Release Production" workflow runs. Before that, the check uses the release's own copy, `https://cloud-file-manager.concord.org/version/<tag>/autolaunch/autolaunch.html`, with the link's `documentId` and `server` unchanged.

### Commits and release

- **R13.** Dependency and lockfile changes are in commits separate from code changes, and each commit passes Jest, `tsc` and lint on its own.
- **R14.** CFM-24 does not change the version. It ships in the final CFM release, which CODAP-1772 publishes and moves CODAP onto, and the autolaunch change goes live when that release is deployed to `cloud-file-manager.concord.org`. After CODAP-1772, CODAP's `npm ls decode-uri-component` shows nothing under CFM and CODAP's `npm audit` no longer reports the 3 high findings above.

## Technical Notes

- Files: `src/code/providers/interactive-api-provider.ts` and its test, `src/code/autolaunch/autolaunch.ts`, a new `src/code/autolaunch/codap-launch-url.ts` with its test, `package.json` and `package-lock.json`. Autolaunch has no tests today; its URL building moves into the new module so it can be tested without the code that registers the page's iframe-phone listeners.
- `URL` and `URLSearchParams` are in every browser CFM supports and in Jest's jsdom environment.
- CI runs on Node 20 (`.github/workflows`); the measurements above used Node 20.20.2 and npm 10.
- `src/code/utils/get-query-param.ts`, `src/code/utils/url-params.ts` and autolaunch's own `getURLParam` parse the query by hand and do not use `query-string`; they stay as they are. The comment above `getURLParam` ("Maybe we can remove this now that we are using queryString") stops being true and goes.
- CFM-27's branch changes no dependency, so it does not conflict with this story's lockfile changes.
- Checked on master by building it in the worktree and reverting afterwards:
  - With only `npm audit fix` applied, Jest (237 tests), `tsc`, lint, the app build and `build:library` all pass.
  - A draft of R5 was compared with query-string 7.1.3 on 12 server URLs (default, trailing `?`, `?app=is`, encoded values, `+`, repeated and key-only parameters, an existing `documentServer` with and without a value, an existing `launchFromLara`, and fragments). Every one gave the same parameters with the same decoded values. The default and both forms `getEncodedServerUrl` makes came out byte for byte the same; the others differ only in parameter order, the encoding of parameters the server URL already had, and the fragment, which is now left as written.
  - With both call sites changed and `query-string` uninstalled, all of the above still pass, `dist/` has no mention of `query-string` or `decode-uri-component`, `npm audit` reports 26 and `npm audit --omit=dev` reports 0.

## Out of Scope

- The development tools that need major versions (CFM-28).
- The version bump, the npm publish and CODAP's move to the new version (CODAP-1772).
- Replacing CFM's hand-written query readers (`get-query-param.ts`, `url-params.ts`, `getURLParam`).
- Changing the Node or npm versions in `engines` or CI.

## Open Questions

### RESOLVED: Judgment call: replace query-string with URL/URLSearchParams, or upgrade to query-string 10?
**Context**: Jira's AI instructions prefer the built-ins. `npm audit` now also offers `query-string` 9.5.1 as a fix, but 9.5.1 depends on `decode-uri-component` 0.5.0, which the same advisory covers (`<=0.5.0`; 0.5.1 is the fixed release).
**Options considered**:
- A) `URL`/`URLSearchParams`, removing the dependency.
- B) `query-string` 10 (ESM-only, Node 22 for its own tests, Jest transform changes).
- C) `query-string` 9.5.1 with `decode-uri-component` 0.5.1.

**Decision**: A. Two small call sites don't justify an ESM-only dependency or a transitive pin, and removing it is what clears CODAP's findings.

### RESOLVED: Judgment call: autolaunch appends to the server URL rather than re-serializing it
**Context**: Rebuilding the whole query with `URLSearchParams.toString()` would write spaces as `+`, and re-sorting like query-string does would keep its fragment re-encoding defect or need extra code to copy.
**Options considered**:
- A) Leave the server URL's text as given and append the two parameters (R5).
- B) Re-serialize every parameter, sorted, to match query-string's output byte for byte, fragment defect included.

**Decision**: A. CODAP reads parameters by name, so order and equivalent encodings don't matter, and A passes the fragment through as Jira's instructions ask. The one visible difference from today is that a fragment now reaches CODAP intact.

### RESOLVED: Judgment call: CFM-24 does not bump the version
**Context**: Jira asks that the change "ships in a new CFM version". CFM-25 already sets 2.4.0-pre.0, and CODAP-1772 is the final release that carries this work.
**Options considered**:
- A) No version change here; the final release ships it.
- B) Publish another prerelease (2.4.0-pre.1) from this story.

**Decision**: A. Nothing needs this change before the final release, and a second prerelease would be another publish for Doug with no consumer.

### RESOLVED: Low confidence: repeated query keys
**Context**: Today a repeated `interactiveApi` or `documentId` parses as an array: `interactiveApi=attachment&interactiveApi=attachment` is not treated as `attachment`, and two `documentId`s are fetched as one comma-joined URL. `URLSearchParams.get` takes the first value instead.
**Options considered**:
- A) First value wins (`get`), and tests pin it.
- B) Reproduce today's behavior: a repeated key is never `attachment`, and a repeated `documentId` is joined with commas.

**Decision**: A, confirmed by Doug, since it departs from Jira's "keep repeated-key behavior". Today's results are accidents of the array type (a comma-joined URL is never a real document), no link CFM builds repeats either key, and CODAP's own `interactiveApi` handler already reads the same parameter with `new URLSearchParams(location.search).get("interactiveApi")`, so first-wins matches it. R3 and R4 say so.

### RESOLVED: Low confidence: lodash 4.18 is a minor release
**Context**: `npm audit fix` takes lodash from 4.17.23 to 4.18.1. The advisory range is `4.0.0 - 4.17.23`, and 4.17.23 is the last 4.17 release, so no 4.17.x fixes it.
**Options considered**:
- A) Accept 4.18.1.
- B) Pin an older 4.17.x.

**Decision**: A. B isn't possible. Diffing the two published packages, 4.18.1 changes only `template`, `templateSettings`, `unset` (via `_baseUnset`), `orderBy`, `compact`, `fromPairs`, `random` and `_setCacheHas`. CFM calls `cloneDeep`, `clone`, `merge`, `map`, `isFunction` and `isEmpty`, none of which changed, and its globals bundle exposes the same lodash as `window._`. Jest and the build confirm it in the implementation.

## Self-Review

Roles: Senior Engineer, QA Engineer, Release Engineer, Security Engineer, Downstream (CODAP-1772). Each claim below was checked against the code before it was written down.

### Release Engineer

#### RESOLVED: The autolaunch page doesn't ship in the npm package
`tsconfig-lib.json` excludes `src/code/autolaunch`, and `getLara` hard-codes `https://cloud-file-manager.concord.org/autolaunch/autolaunch.html`. The spec implied every change reaches users through CODAP's npm bump. Fixed: the Background now says the autolaunch change goes live with CFM's production deploy, R14 says so, and R11 checks all of `dist/`, the autolaunch page included.

---

### QA Engineer

#### RESOLVED: Where the interactive API and share-link checks run
R12 asks for by-hand checks of the interactive API provider, the Activity Player link and LARA autolaunch links. None of them runs on a bare page: the provider waits for the host's `initInteractive` message, and the autolaunch page launches CODAP only after LARA or the Activity Player sends one. They need a host page embedding a CODAP built with this CFM. Local file and Google Drive can be checked on CFM's own demo (now in R12).
**Options considered**:
- A) CFM-24's unit tests cover its parsing and building, and the in-host checks (interactive API save and reopen, the Activity Player link and an autolaunch link) are part of CODAP-1772's checks, where CODAP runs this CFM release anyway.
- B) CFM-24 runs them itself: link the branch into a local CODAP with yalc and embed it in the Activity Player.

**Decision**: A (Doug). R12 says so; CODAP-1772's checks take the interactive API, the Activity Player link and an autolaunch link.

---

### Checked, no change needed

- **Engines.** None of the runtime packages `npm audit fix` updates changes its `engines` field (`@aws-sdk/xml-builder` stays `>=20`, `@smithy/types` `>=18`, `nanoid` unchanged, `lodash` none).
- **CODAP's tree.** On CODAP's `main` lockfile, the only package depending on `decode-uri-component` is CFM's `query-string`, so R14's expectation holds.
- **Fragment route.** Autolaunch's `getURLParam` stops at a raw `#`, and `getLara` encoded the whole `server` value, so a fragment reaches `server` only when the configured CODAP URL itself has one. The Background's description stands.
- **Security.** Passing the fragment through unchanged adds no new input: `server` is already a caller-chosen URL loaded into the iframe, as today.

