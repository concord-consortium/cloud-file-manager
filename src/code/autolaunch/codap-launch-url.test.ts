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
