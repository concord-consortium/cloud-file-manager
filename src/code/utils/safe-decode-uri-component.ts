// Like decodeURIComponent, but returns the text unchanged when it isn't valid percent-encoding
// (e.g. a hand-edited "%%20"), so a malformed URL can't throw out of the code that reads it.
export function safeDecodeURIComponent(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
