import { Base64 } from "js-base64"
import getHashParam from "../utils/get-hash-param"
import { codapLaunchUrl, kDefaultCodapUrl, withLaunchParams } from "./codap-launch-url"

const documentServer = "documentServer=https%3A%2F%2Fdocument-store.concord.org%2F"

describe("codapLaunchUrl", () => {
  afterEach(() => {
    window.location.hash = ""
  })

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

  it("encodes the whole fragment, = and : included", () => {
    expect(codapLaunchUrl("https://codap.concord.org/app/#file=examples:Mammals"))
      .toBe(`https://codap.concord.org/app/?${documentServer}#file%3Dexamples%3AMammals`)
    expect(codapLaunchUrl("https://codap.concord.org/app/?a=1#shared=abc%20def"))
      .toBe(`https://codap.concord.org/app/?a=1&${documentServer}#shared%3Dabc%20def`)
    expect(codapLaunchUrl("https://codap.concord.org/app/?documentServer=x#copy=a(1)"))
      .toBe("https://codap.concord.org/app/?documentServer=x#copy%3Da%281%29")
    expect(codapLaunchUrl("https://codap.concord.org/app/#file=a%2Bb+c"))
      .toBe(`https://codap.concord.org/app/?${documentServer}#file%3Da%2Bb%20c`)
    expect(codapLaunchUrl("https://codap.concord.org/app/#file=%E0%A4%A"))
      .toBe(`https://codap.concord.org/app/?${documentServer}#file%3D%25E0%25A4%25A`)
    // a malformed fragment is kept as written, except that "+" is a space, as in a well-formed one
    expect(codapLaunchUrl("https://codap.concord.org/app/#file=a+b%"))
      .toBe(`https://codap.concord.org/app/?${documentServer}#file%3Da%20b%25`)
  })

  it("leaves no hash parameter for CFM to open ahead of the LARA launch state", () => {
    const fragment = "#file=examples:Mammals&shared=abc"
    window.location.hash = fragment
    expect(getHashParam("file")).toBe("examples:Mammals")
    expect(getHashParam("shared")).toBe("abc")

    const launchUrl = codapLaunchUrl(`https://codap.concord.org/app/${fragment}`)
    window.location.hash = new URL(launchUrl).hash
    expect(window.location.hash).not.toBe("")
    expect(getHashParam("file")).toBeNull()
    expect(getHashParam("shared")).toBeNull()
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
