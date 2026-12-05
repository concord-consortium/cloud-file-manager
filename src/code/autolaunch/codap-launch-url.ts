import { Base64 } from "js-base64"
import { safeDecodeURIComponent } from "../utils/safe-decode-uri-component"

export const kDefaultCodapUrl = "https://codap.concord.org/releases/latest/"
const kDocumentServerUrl = "https://document-store.concord.org/"

const paramName = (pair: string) => new URLSearchParams(pair).keys().next().value

const strictEncode = (text: string) =>
  encodeURIComponent(text).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

const safeDecode = (text: string) => safeDecodeURIComponent(text.replace(/\+/g, " "))

// Encodes the fragment, `=` included, so CFM's hash reader in CODAP (`utils/get-hash-param.ts`), which splits on
// `&` and `=` before decoding, finds no `file=` or `shared=` pair in it: either would open ahead of the LARA launch
// state and skip the student's saved run.
function withInertFragment(url: string) {
  const hashStart = url.indexOf("#")
  return hashStart < 0 ? url : `${url.slice(0, hashStart)}#${strictEncode(safeDecode(url.slice(hashStart + 1)))}`
}

// Adds `name=value` to the URL's query, keeping the path, the fragment and the other non-empty pairs as written.
// When the query already has `name`, `replace` decides whether the new value replaces it or the URL is returned as is.
function addQueryParam(url: string, name: string, value: string, replace: boolean) {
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
  return withInertFragment(addQueryParam(server || kDefaultCodapUrl, "documentServer", kDocumentServerUrl, false))
}

export function withLaunchParams(launchUrl: string, launchParams: Record<string, any>) {
  return addQueryParam(launchUrl, "launchFromLara", Base64.encode(JSON.stringify(launchParams)), true)
}
