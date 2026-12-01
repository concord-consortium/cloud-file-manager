import { Base64 } from "js-base64"

export const kDefaultCodapUrl = "https://codap.concord.org/releases/latest/"
export const kDocumentServerUrl = "https://document-store.concord.org/"

const paramName = (pair: string) => new URLSearchParams(pair).keys().next().value

// Adds `name=value` to the URL's query and leaves the rest of the URL exactly as written.
// When the query already has `name`, `replace` decides whether the new value replaces it or the URL is returned as is.
// The fragment in particular must not be re-encoded: CFM's hash reader in CODAP (`utils/get-hash-param.ts`)
// splits it on `&` and `=` before decoding, so `#file%3Dexamples%3AMammals` finds no `file` parameter.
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
