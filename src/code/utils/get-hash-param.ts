import { safeDecodeURIComponent } from "./safe-decode-uri-component"

export default function(param: string): string | null {
  let ret = null
  location.hash.substr(1).split("&").some(function(pair) {
    const key = pair.split("=")[0]
    if (key === param) {
      let value = pair.split("=")[1]
      // decode at least once, then again for multiply-encoded values; a malformed pass leaves
      // the value as it was, which also ends the loop
      let decoded = safeDecodeURIComponent(value)
      while (decoded !== value) {
        value = decoded
        if (!/%20|%25/.test(value)) { break }
        decoded = safeDecodeURIComponent(value)
      }
      return ret = value
    }
    return false
  })
  return ret
}
