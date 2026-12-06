
import S3Provider from "./s3-provider"
import { CloudMetadata } from "./provider-interface"
import { createCFMTestClient } from "../../test/test-utils"
import tr from "../utils/translate"

const client = createCFMTestClient()

describe("S3ShareProvider", () => {
  const provider = new S3Provider(client)
  describe("load(metadata: CloudMetadata, callback: callbackSigLoad)", () => {
    describe("when using a legacy documentID", () => {
      it('should return a legacy url', () => {
        const contentId = "1234"
        const metadata = new CloudMetadata({filename: "test", sharedContentId: contentId})
        const callback = (err:string, content: any) => true
        const loadFromUrl = jest.fn(() => Promise.resolve())
        provider.loadFromUrl = loadFromUrl
        provider.load(metadata, callback)
        expect(loadFromUrl).toHaveBeenCalledTimes(1)
        expect(loadFromUrl).toHaveBeenCalledWith(expect.stringMatching("legacy-document-store/1234"), metadata, callback)
      })
    })

    describe("when the ID is a full URL", () => {
      it('should return the url', () => {
        const urlToContent = "https://somethingcool/1234sdfsf/foo.txt"
        const metadata = new CloudMetadata({filename: "test", sharedContentId: urlToContent})
        const callback = (err:string, content: any) => true
        const loadFromUrl = jest.fn(() => Promise.resolve())
        provider.loadFromUrl = loadFromUrl
        provider.load(metadata, callback)
        expect(loadFromUrl).toHaveBeenCalledTimes(1)
        expect(loadFromUrl).toHaveBeenCalledWith(urlToContent, metadata, callback)
      })
    })

  })

  describe("loadFromUrl", () => {
    const url = "https://example.com/shared/doc.json"
    const globalFetch = global.fetch
    let fetchProvider: S3Provider

    const mockFetch = (impl: () => Promise<Partial<Response>>) => {
      global.fetch = jest.fn(impl) as unknown as typeof fetch
    }
    const jsonResponse = (status: number, body: any): Partial<Response> => ({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body)
    })
    // Resolves with the first callback invocation, and waits briefly so a
    // second, unexpected invocation would also be recorded.
    const loadAndCollect = (metadata = new CloudMetadata({ filename: "test" })) => {
      const calls: Array<[any, any]> = []
      return new Promise<Array<[any, any]>>(resolve => {
        fetchProvider.loadFromUrl(url, metadata, (err: any, content: any) => {
          calls.push([err, content])
          setTimeout(() => resolve(calls), 10)
        })
      })
    }

    beforeEach(() => {
      fetchProvider = new S3Provider(client)
    })
    afterEach(() => {
      global.fetch = globalFetch
    })

    it("reports a network-level fetch failure to the callback", async () => {
      mockFetch(() => Promise.reject(new TypeError("Failed to fetch")))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_NETWORK_ERROR"))
    })

    it("reports a network failure while reading the response body as a network error", async () => {
      mockFetch(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.reject(new TypeError("Failed to fetch"))
      }))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_NETWORK_ERROR"))
    })

    it("reports a response body that isn't valid JSON as a parse error", async () => {
      mockFetch(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError("Unexpected token <"))
      }))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_PARSE_ERROR"))
    })

    it("reports a valid-JSON body that isn't a document as a parse error", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined)
      mockFetch(() => Promise.resolve(jsonResponse(200, null)))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_PARSE_ERROR"))
      expect(consoleError).toHaveBeenCalledTimes(1)
      consoleError.mockRestore()
    })

    it("reports a non-404 HTTP error with its status", async () => {
      mockFetch(() => Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.reject(new SyntaxError("Unexpected token <"))
      }))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_HTTP_ERROR", { status: "500" }))
      expect(calls[0][0]).toContain("500")
    })

    it("reports a 404 with the shared-document 404 message", async () => {
      mockFetch(() => Promise.resolve(jsonResponse(404, {})))
      const calls = await loadAndCollect()
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBe(tr("~DOCSTORE.LOAD_SHARED_404_ERROR"))
    })

    it("passes the loaded content to the callback on success", async () => {
      mockFetch(() => Promise.resolve(jsonResponse(200, { name: "My Doc", content: {} })))
      const metadata = new CloudMetadata({})
      const calls = await loadAndCollect(metadata)
      expect(calls).toHaveLength(1)
      expect(calls[0][0]).toBeNull()
      expect(metadata.name).toBe("My Doc")
      expect(calls[0][1].get("docName")).toBe(metadata.filename)
    })

    it("doesn't report an exception thrown by the success callback as a load failure", async () => {
      mockFetch(() => Promise.resolve(jsonResponse(200, { name: "My Doc", content: {} })))
      const callback = jest.fn((err: any) => {
        if (!err) throw new Error("client failed to open document")
      })
      const result = fetchProvider.loadFromUrl(url, new CloudMetadata({ filename: "test" }), callback)
      // the client's exception propagates rather than being reported as a load error
      await expect(result).rejects.toThrow("client failed to open document")
      expect(callback).toHaveBeenCalledTimes(1)
      expect(callback.mock.calls[0][0]).toBeNull()
    })
  })
})
