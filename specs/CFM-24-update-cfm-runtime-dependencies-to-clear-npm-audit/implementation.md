# Implementation Plan: Update Runtime Dependencies and Replace query-string

**Jira**: https://concord-consortium.atlassian.net/browse/CFM-24
**Requirements Spec**: [requirements.md](requirements.md)
**Status**: **In Development**

## Implementation Plan

Four commits: two code commits that stop using `query-string` while it is still installed, then two dependency commits that touch only `package.json` and `package-lock.json`. Each commit passes Jest, `tsc` and lint on its own (R13). Measured by building the plan from this file's code blocks on CFM-25's branch: Jest goes 268 → 276 → 284, then stays 284 through both dependency commits.

This branch sits on CFM-25's branch (`CFM-25-partner-logo-demo-storage-tab`), so the dependency commits are made on top of its 2.4.0-pre.0 version lines. If CFM-25 merges first, rebase onto master before starting. Run the dependency commands on that base; never hand-merge `package-lock.json`. If a later rebase conflicts in the lockfile, drop the two dependency commits and rerun their commands on the new base.

All commands use the Node version CI uses (20).

### Read the interactive API provider's URL parameters with URLSearchParams

**Summary**: Replaces the three `queryString.parse(location.search)` calls in the interactive API provider with `URLSearchParams` (R2 to R4) and adds tests for each (R6). `query-string` stays installed, since autolaunch still imports it.

**Files affected**:
- `src/code/providers/interactive-api-provider.ts`: three call sites and the import.
- `src/code/providers/interactive-api-provider.test.ts`: a new `URL parameters` block.

**Estimated diff size**: ~81 lines (9 source, 72 test).

Source changes:

```ts
// remove
import queryString from 'query-string'

// shouldSaveAsAttachment
-  const interactiveApi = queryString.parse(location.search).interactiveApi
+  const interactiveApi = new URLSearchParams(location.search).get("interactiveApi")

// handleInitialInteractiveState
-      documentId: queryString.parse(location.search).documentId as string,
+      documentId: new URLSearchParams(location.search).get("documentId") || undefined,

// handleUrlParams
-    const params = queryString.parse(location.search)
-    // can have a value or be null (present without a value)
-    if (params.interactiveApi !== undefined) {
+    if (new URLSearchParams(location.search).has("interactiveApi")) {
       return true
     }
```

`get` returns the first value of a repeated key and `""` for a key with no value; `|| undefined` turns a missing or empty `documentId` into "no shared document", which `openSaved` already treats the same as `null`. `has` is true for `?interactiveApi` and `?interactiveApi=`, as the old `!== undefined` check was.

Tests, appended inside the top-level `describe('InteractiveApiProvider')`, using the file's existing `setQueryParams`, `mockApi` and `mockFetch`:

```ts
  describe('URL parameters', () => {
    beforeEach(() => {
      mockApi.getInitInteractiveMessage.mockImplementation(() => Promise.resolve({
        version: 1, mode: "runtime", classInfoUrl: "https://concord.org/classInfo",
        interactive: { id: "mw_interactive_100", name: "" }
      }))
    })

    it('handles its URLs when interactiveApi is present, with or without a value', () => {
      const provider = new InteractiveApiProvider({}, new CloudFileManagerClient())
      for (const params of ["interactiveApi", "interactiveApi=", "interactiveApi=true", "a=1&interactiveApi"]) {
        setQueryParams(params)
        expect(provider.handleUrlParams()).toBe(true)
      }
      for (const params of ["", "a=1", "interactiveApiX=1"]) {
        setQueryParams(params)
        expect(provider.handleUrlParams()).toBeFalsy()
      }
    })

    it('forces attachments only for interactiveApi=attachment, taking the first of repeated values', () => {
      const small = "x"
      const cases: Array<[string, boolean]> = [
        [`interactiveApi=${kAttachmentUrlParameter}`, true],
        [`interactiveApi=${kAttachmentUrlParameter}&interactiveApi=true`, true],
        [`interactiveApi=true&interactiveApi=${kAttachmentUrlParameter}`, false],
        ["interactiveApi=true", false],
        ["interactiveApi", false],
        ["", false]
      ]
      for (const [params, expected] of cases) {
        setQueryParams(params)
        expect(shouldSaveAsAttachment(small)).toBe(expected)
      }
    })

    const openFromQuery = async (params: string) => {
      mockApi.setInteractiveState.mockImplementation(() => Promise.resolve())
      mockFetch.mockImplementation(() => ({ ok: true, json: () => Promise.resolve("foo") }))
      setQueryParams(params)
      const client = new CloudFileManagerClient()
      client.setAppOptions({ providers: ['interactiveApi'] })
      client.connect()
      const provider = client.providers[InteractiveApiProvider.Name] as InteractiveApiProvider
      await provider.isReady()
    }

    it('fetches the decoded documentId', async () => {
      const shared = "https://models-resources.concord.org/shared/a b.json?x=1&y=2"
      await openFromQuery(`interactiveApi&documentId=${encodeURIComponent(shared)}`)
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(mockFetch.mock.calls[0][0]).toBe(shared)
    })

    it('decodes + in documentId as a space', async () => {
      await openFromQuery("interactiveApi&documentId=https://initial/a+b")
      expect(mockFetch.mock.calls[0][0]).toBe("https://initial/a b")
    })

    it('fetches the first documentId when it is repeated', async () => {
      await openFromQuery("interactiveApi&documentId=https://initial/one&documentId=https://initial/two")
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(mockFetch.mock.calls[0][0]).toBe("https://initial/one")
    })

    it.each(["interactiveApi", "interactiveApi&documentId", "interactiveApi&documentId="])(
      'starts an empty document when %s has no documentId value', async (params) => {
        await openFromQuery(params)
        expect(mockFetch).not.toHaveBeenCalled()
        expect(mockApi.setInteractiveState).toHaveBeenCalledWith("")
      })
  })
```

Each test was run against these mutations, and each mutation fails at least one: `has` replaced by a truthy `get` (2 fail), the last repeated `interactiveApi` taken instead of the first (2), repeated `documentId`s joined with commas (1), spaces in `documentId` turned back into `+` (2).

---

### Build the autolaunch CODAP URL without query-string

**Summary**: Moves autolaunch's URL building into a small module with no page side effects, written with plain string handling and `URLSearchParams`, and tests it (R5, R6). The server URL is kept as written and the two parameters are appended, so the fragment is no longer re-encoded.

**Files affected**:
- `src/code/autolaunch/codap-launch-url.ts`: new.
- `src/code/autolaunch/codap-launch-url.test.ts`: new.
- `src/code/autolaunch/autolaunch.ts`: uses the module; drops `codap_v2_link`, the `query-string` and `js-base64` imports, the commented-out `$.param.querystring` line, and the comment above `getURLParam` that mentions `queryString`.

**Estimated diff size**: ~125 lines (30 module, 59 test, 33 in `autolaunch.ts`, mostly removed).

`src/code/autolaunch/codap-launch-url.ts`:

```ts
import { Base64 } from "js-base64"

export const kDefaultCodapUrl = "https://codap.concord.org/releases/latest/"
export const kDocumentServerUrl = "https://document-store.concord.org/"

const paramName = (pair: string) => new URLSearchParams(pair).keys().next().value

// Adds `name=value` to the URL's query and leaves the rest of the URL exactly as written.
// When the query already has `name`, `replace` decides whether the new value replaces it or the URL is returned as is.
export function addQueryParam(url: string, name: string, value: string, replace: boolean) {
  const hashStart = url.indexOf("#")
  const beforeHash = hashStart < 0 ? url : url.slice(0, hashStart)
  const hash = hashStart < 0 ? "" : url.slice(hashStart)
  const queryStart = beforeHash.indexOf("?")
  const path = queryStart < 0 ? beforeHash : beforeHash.slice(0, queryStart)
  const pairs = queryStart < 0 ? [] : beforeHash.slice(queryStart + 1).split("&").filter(pair => pair !== "")
  const hasName = pairs.some(pair => paramName(pair) === name)
  if (hasName && !replace) return url
  const kept = pairs.filter(pair => paramName(pair) !== name)
  kept.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
  return `${path}?${kept.join("&")}${hash}`
}

export function codapLaunchUrl(server?: string) {
  return addQueryParam(server || kDefaultCodapUrl, "documentServer", kDocumentServerUrl, false)
}

export function withLaunchParams(launchUrl: string, launchParams: Record<string, any>) {
  return addQueryParam(launchUrl, "launchFromLara", Base64.encode(JSON.stringify(launchParams)), true)
}
```

`autolaunch.ts`:

```ts
-import { Base64 } from "js-base64"
-import queryString from "query-string"
+import { codapLaunchUrl, withLaunchParams } from "./codap-launch-url"

-// TODO: Maybe we can remove this now that we are using queryString
 function getURLParam(name: string) {

-// Adds query params to CODAP urls
-// ... (the whole codap_v2_link function)

-  const launchUrl = codap_v2_link(server)
+  const launchUrl = codapLaunchUrl(server)

-    // var src = $.param.querystring(launchUrl, {launchFromLara: Base64.encode(JSON.stringify(launchParams))});
-    var src = queryString.stringifyUrl({
-      url: launchUrl,
-      query: {
-        launchFromLara: Base64.encode(JSON.stringify(launchParams))
-      }
-    })
+    var src = withLaunchParams(launchUrl, launchParams)
```

`src/code/autolaunch/codap-launch-url.test.ts`:

```ts
import { Base64 } from "js-base64"
import { codapLaunchUrl, kDefaultCodapUrl, withLaunchParams } from "./codap-launch-url"

const documentServer = "documentServer=https%3A%2F%2Fdocument-store.concord.org%2F"

describe("codapLaunchUrl", () => {
  it("adds the document server to the default CODAP URL", () => {
    expect(codapLaunchUrl()).toBe(`${kDefaultCodapUrl}?${documentServer}`)
    expect(codapLaunchUrl("")).toBe(`${kDefaultCodapUrl}?${documentServer}`)
  })

  it("adds the document server to the server URLs LARA links carry", () => {
    const server = "https://codap.concord.org/releases/latest/"
    expect(codapLaunchUrl(`${server}?`)).toBe(`${server}?${documentServer}`)
    expect(codapLaunchUrl(`${server}?app=is`)).toBe(`${server}?app=is&${documentServer}`)
  })

  it("keeps the server URL's parameters as written", () => {
    const server = "https://codap.concord.org/app/?url=https%3A%2F%2Fx.org%2Fa%20b.json&q=a+b&flag&empty=&n=1&n=2"
    expect(codapLaunchUrl(server)).toBe(`${server}&${documentServer}`)
  })

  it("keeps a document server the server URL already has", () => {
    for (const server of [
      "https://codap.concord.org/app/?documentServer=https://other.org/",
      "https://codap.concord.org/app/?a=1&documentServer"
    ]) {
      expect(codapLaunchUrl(server)).toBe(server)
    }
  })

  it("keeps the fragment as written", () => {
    expect(codapLaunchUrl("https://codap.concord.org/app/#file=examples:Mammals"))
      .toBe(`https://codap.concord.org/app/?${documentServer}#file=examples:Mammals`)
    expect(codapLaunchUrl("https://codap.concord.org/app/?a=1#shared=abc%20def"))
      .toBe(`https://codap.concord.org/app/?a=1&${documentServer}#shared=abc%20def`)
  })
})

describe("withLaunchParams", () => {
  const launchParams = { url: "https://x.org/state?a=1&b=2", source: "https://x.org/a b.json", collaboratorUrls: ["c"] }
  const encoded = encodeURIComponent(Base64.encode(JSON.stringify(launchParams)))

  it("adds the launch parameters, encoded, after the existing ones and before the fragment", () => {
    const launchUrl = `https://codap.concord.org/app/?a=1&${documentServer}#file=examples:Mammals`
    expect(withLaunchParams(launchUrl, launchParams))
      .toBe(`https://codap.concord.org/app/?a=1&${documentServer}&launchFromLara=${encoded}#file=examples:Mammals`)
  })

  it("round-trips the launch parameters", () => {
    const src = new URL(withLaunchParams(codapLaunchUrl(), launchParams))
    expect(JSON.parse(Base64.decode(src.searchParams.get("launchFromLara")!))).toEqual(launchParams)
  })

  it("replaces a launchFromLara the URL already has", () => {
    expect(withLaunchParams("https://codap.concord.org/app/?launchFromLara=old&x=1", launchParams))
      .toBe(`https://codap.concord.org/app/?x=1&launchFromLara=${encoded}`)
  })
})
```

Mutations checked, each failing at least one test: replacing an existing `documentServer` instead of keeping it (1 fails), dropping the fragment (2), never keeping an existing parameter (1), keeping an existing `launchFromLara` instead of replacing it (1), skipping `encodeURIComponent` (4), keeping empty query segments so a bare `?` becomes `?&` (1).

`js-base64` stays a dependency: `autolaunch.ts` no longer imports it, but the new module does, and other CFM files use it.

---

### Remove query-string

**Summary**: Drops the `query-string` dependency now that nothing imports it (R1). Lockfile and `package.json` only.

**Files affected**:
- `package.json`: the `query-string` line.
- `package-lock.json`: removes the `query-string`, `filter-obj`, `split-on-first` and `strict-uri-encode` entries. `decode-uri-component` 0.2.2 stays in the lockfile, now marked `dev`, because live-server's `source-map-resolve` still uses it (CFM-28 removes that).

**Estimated diff size**: 1 line in `package.json`, about 47 lockfile lines on CFM-25's branch.

```bash
npm uninstall query-string
grep -rn "query-string" src || echo "no imports left"
```

---

### Apply npm audit fix

**Summary**: Takes every fix `npm audit` offers within the existing ranges (R7, R9): runtime `lodash`, `@aws-sdk/xml-builder` (dropping `fast-xml-parser`) and `nanoid`, plus the development-tool fixes. Lockfile only.

**Files affected**:
- `package-lock.json`.

**Estimated diff size**: lockfile only (637 changed lines on CFM-25's branch after the removal).

```bash
npm audit fix            # never --force
git diff --name-only     # must be package-lock.json only; if package.json changed, stop and look
npm ci
npm audit --omit=dev     # expect: found 0 vulnerabilities (R8)
npm audit                # every remaining finding needs a major or has no fix (R10)
```

If `npm audit fix` ever proposes a change to `package.json`, that is a range change, which R9 rules out: revert it and leave that finding to CFM-28.

---

## Checks before the pull request

Run on the branch head after the last commit:

- `npm run lint`, `npx tsc --noEmit -p .`, `npm run test:coverage -- --runInBand` (as CI does), `npm run build` and `npm run build:library` (R11).
- `grep -rlE "query-string|decode-uri-component" dist` prints nothing (R11). On master the same command lists the library's `interactive-api-provider.js` (cjs and esm), `js/app.js` and `autolaunch/autolaunch.js`, so it can tell the difference.
- `npm audit --omit=dev` reports 0, and `npm audit`'s remaining findings, grouped by the major they need, go in the pull request body as CFM-28's list (R10).
- By hand, on the branch's demo build (`npm start`, or the branch deploy at `models-resources.concord.org/cloud-file-manager/branch/<branch>/examples/`):
  - `all-providers.html`: open and save a document with Local File and with Google Drive (R12);
  - `enable-lara-sharing.html`: share a document and check the Activity Player tab's link has the same form as on master (`<CODAP>?interactiveApi&documentId=<encoded URL>`). The dialog has no LARA tab; autolaunch's URL building is covered by its unit tests.
- The pull request requests no reviewers.

## Open Questions

<!-- Implementation-focused questions only. Requirements questions go in requirements.md. -->

### RESOLVED: Judgment call: a new module for the autolaunch URL code
**Context**: `autolaunch.ts` registers iframe-phone listeners and sets `window.autolaunchInteractive` when imported, so testing `codap_v2_link` in place means importing all of that.
**Options considered**:
- A) A new side-effect-free `codap-launch-url.ts`.
- B) Export `codap_v2_link` from `autolaunch.ts` and mock iframe-phone and jQuery in the test.

**Decision**: A. The test imports only the URL code, and the module has no dependency the library build has to care about (`src/code/autolaunch` stays excluded from it).

### RESOLVED: Judgment call: two dependency commits
**Context**: Removing `query-string` and running `npm audit fix` both rewrite the lockfile.
**Options considered**:
- A) Separate commits, removal first.
- B) One dependency commit.

**Decision**: A. The removal is the story's main change and reviews as a few lockfile entries; the audit fix is a long mechanical diff. Separate commits also let either be redone on its own after a rebase.

## Self-Review

Roles: Commit Reviewer, Test Writer, Release Engineer, Senior Engineer. The whole plan was built in a throwaway worktree on CFM-25's branch head, applying this file's code blocks verbatim, one step at a time, then deleted.

### Release Engineer

#### RESOLVED: The removal step named the wrong lockfile entries
It said `decode-uri-component` leaves the lockfile. `npm uninstall query-string` removes `query-string`, `filter-obj`, `split-on-first` and `strict-uri-encode`; `decode-uri-component` 0.2.2 stays, flagged `dev`, because live-server's `source-map-resolve` depends on it. The step now says so. R8 is unaffected (`npm audit --omit=dev` reports 0), and the dev finding is in CFM-28's live-server group.

---

### Test Writer

#### RESOLVED: R11's `dist` check named too little
`query-string` also ends up in the app bundle (`dist/js/app.js`), not only the library and the autolaunch page. R11 now covers all of `dist/`, and the plan's check notes that the grep finds all four files on master.

---

### Checked, no change needed

- **Step independence.** On CFM-25's branch: step 1 alone, Jest 276, `tsc` and lint clean, with `query-string` still installed; with step 2, 284; after the removal, 284; after `npm audit fix`, 284 and `test:coverage --runInBand` 284. `npm audit fix` left `package.json` alone, and `npm audit` then reported 26 (9 moderate, 15 high, 2 critical) with `--omit=dev` at 0, as on master. The app build and `build:library` pass.
- **Console output.** The new tests print nothing.
- **Mutations.** Each mutation listed under the two code steps fails the number of tests stated.
- **`js-base64`.** Still used by `lara-provider.ts` and the new module after `autolaunch.ts` stops importing it.

### Self-review round 1

Roles: QA Engineer, Product Manager, Spec Consistency, Commit Reviewer. Checked against CFM-25's head, which the spec commit now sits on.

#### RESOLVED: The Share dialog has no LARA link any more
Both specs, and the by-hand check, said the Share dialog makes a LARA link to the autolaunch page. Its LARA tab was removed in "Removed LARA tab from sharing dialog": `share-dialog-tabs-view.tsx` offers only Link, Embed and Activity Player tabs, so `getLara` (and the `'lara'` case in `copy`) can't be reached from the UI. The autolaunch page is still live for LARA links made before then. The Background, R12, the CODAP-1772 handoff and the demo check now say so; the demo check covers the Activity Player link only, and autolaunch is covered by its unit tests plus one existing autolaunch link checked in CODAP-1772. Removing the unreachable `getLara` code is out of scope: this story doesn't orphan it.

#### RESOLVED: Rebase instructions were stale
The plan still said to rebase onto CFM-25's branch before the first commit, which is now done. It now says the branch sits there and to rebase onto master first only if CFM-25 merges first. requirements.md records the baseline on CFM-25's head (Jest 268, `npm audit` 51).

#### Checked, no change needed
- **Base unchanged since stage 7.** The plan's measurements were made on the same CFM-25 head, so they stand. The autolaunch module and its tests, re-extracted from this file after the test rename, still pass (8 tests).
- **CFM-27.** Its branch touches neither `package.json`, the lockfile, `autolaunch/` nor `interactive-api-provider.ts`, so it doesn't overlap this plan.
- **Jira.** CFM-24's text matches the stage 8 answers, though its Checks paragraph still says "the Share dialog's LARA and Activity Player links".

### Self-review round 2

Roles: Senior Engineer, Test Writer, Release Engineer, Security Engineer, Spec Consistency. Checked against the spec commit's base, CFM-25's head, which hasn't moved.

#### RESOLVED: requirements.md's file list left out the new module
Technical Notes listed every file the plan touches except `codap-launch-url.ts` and its test, which the autolaunch step creates. They are now listed.

#### Checked, no change needed
- **Test timing.** The `URL parameters` tests assert on `fetch` and `setInteractiveState` calls made after `openProviderFileWhenConnected` schedules the open, as the existing `documentId` tests do. With the step's code applied on this base, the block passed 15 runs out of 15, and each empty-`documentId` case asserts the empty-document call, so it can't pass by never opening.
- **Release route.** `release_production.yml` copies a tag's whole `version/<tag>/` folder to the top level, `autolaunch/` included, and `https://cloud-file-manager.concord.org/autolaunch/autolaunch.html` is live (200). The spec's statement that the autolaunch change goes live with the production deploy holds.
- **Demo URLs.** Both the README's `cloud-file-manager.concord.org/branch/<name>/` and CI's `models-resources.concord.org/cloud-file-manager/branch/<name>/` serve the examples (200 for `master`), so the plan's demo check works with either.
- **Encoding.** Base64 output uses only letters, digits, `+`, `/` and `=`, which `encodeURIComponent` and query-string's strict encoding write the same way, so `launchFromLara` is byte for byte unchanged.
- **Docs.** No README, `doc/` or `CLAUDE.md` text describes query-string or autolaunch's URL building, so no prose goes stale.

### Self-review round 3

Roles: Product Manager, Downstream (CODAP-1772), Implementer, Mutation Tester. The whole plan was built again from this file's code blocks in a throwaway worktree on the spec commit, then deleted: Jest 268 → 276 → 284 → 284 → 284, `tsc` and lint clean at every step, `test:coverage --runInBand` 284, the app build and `build:library` clean, nothing in `dist/` mentions `query-string`, `npm audit` 26 and `--omit=dev` 0. `npm audit fix` changed only the lockfile.

#### RESOLVED: The autolaunch check in CODAP-1772 would test the old page
R12 sent the autolaunch link check to CODAP-1772, but that check doesn't depend on CODAP's version. LARA links point at `https://cloud-file-manager.concord.org/autolaunch/autolaunch.html`, and the live `autolaunch.js` there is still the query-string build (it contains `parseFragmentIdentifier`). It changes only when CFM's "Release Production" workflow copies a tag to the top level. Each tag's own copy is served at `/version/<tag>/autolaunch/autolaunch.html` (200 for `v2.3.2`; the path needs the `v`). R12 now says to use that copy, or to wait for the production deploy. CODAP-1772's Jira text says only "an existing LARA link that opens through the autolaunch page".

#### RESOLVED: The Project Owner Overview said users see no change
Two behaviors change on purpose: a fragment in an old LARA link's CODAP address now arrives intact, and a repeated `interactiveApi` or `documentId` takes its first value. The second has no real link behind it, but the first is a user-visible fix, so the overview now names it.

#### Checked, no change needed
- **Mutations not caught.** Each was run against the step's code. Replacing `has` with `get(...) !== null`, replacing `|| undefined` with `?? undefined`, or dropping `|| undefined` altogether leaves all 25 provider tests green and `tsc` clean. All three are equivalent in behavior: `has` and `!== null` agree for every query, and `openSaved` treats `null`, `""` and `undefined` alike. `tsc` can't catch the dropped `|| undefined` because `tsconfig.json` doesn't enable `strict`, so null checks are off. The `|| undefined` stays because it makes the value match `documentId?: string`.
- **CODAP-1772's text.** Its Jira text already carries the `npm ls`/`npm audit` check and the in-host checks this spec hands it. Jira links it as blocked by both CFM-24 and CFM-27.
