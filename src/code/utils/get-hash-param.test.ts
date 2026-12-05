import getHashParam from "./get-hash-param"

describe('getHashParam', () => {
  const originalLocation = window.location

  const setHash = (hash: string) => {
    delete window.location
    window.location = new URL(`https://concord.org/app/${hash}`) as unknown as Location
  }

  afterEach(() => {
    delete window.location
    window.location = originalLocation
  })

  it('returns null when the param is absent', () => {
    setHash("#other=1")
    expect(getHashParam("file")).toBeNull()
  })

  it('decodes an encoded value', () => {
    setHash("#file=examples:Getting%20started%20with%20CODAP")
    expect(getHashParam("file")).toBe("examples:Getting started with CODAP")
  })

  it('decodes a value with no encoded spaces or percent signs', () => {
    setHash("#shared=https%3A%2F%2Fcfm-shared.concord.org%2Fabc%2Ffile.json")
    expect(getHashParam("shared")).toBe("https://cfm-shared.concord.org/abc/file.json")
  })

  it('decodes a doubly-encoded value fully', () => {
    setHash("#file=examples:Getting%2520started")
    expect(getHashParam("file")).toBe("examples:Getting started")
  })

  it('stops decoding once no encoded space or percent sign is left', () => {
    // "%253A" decodes to "%3A", a literal sequence in the name that must not become ":"
    setHash("#file=a%253Ab")
    expect(getHashParam("file")).toBe("a%3Ab")
  })

  it('returns a malformed value undecoded instead of throwing', () => {
    setHash("#file=examples:Getting%20started%%2020with%20CODAP.")
    expect(getHashParam("file")).toBe("examples:Getting%20started%%2020with%20CODAP.")
  })

  it('keeps the last good decode when a later pass is malformed', () => {
    // the first pass yields "a%20b%" (still contains %20), and the second pass fails on the lone "%"
    setHash("#file=a%2520b%25")
    expect(getHashParam("file")).toBe("a%20b%")
  })
})
