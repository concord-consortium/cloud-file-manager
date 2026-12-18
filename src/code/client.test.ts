import {CloudFileManagerClient, CloudFileManagerClientEvent} from "./client"
import { CloudContent, CloudMetadata, cloudContentFactory } from "./providers/provider-interface"
import { getCurrentLanguage } from "./utils/translate"

jest.mock('@concord-consortium/lara-interactive-api')
const mockApi = require('@concord-consortium/lara-interactive-api')
mockApi.getInitInteractiveMessage.mockImplementation(() => Promise.resolve({
  interactive: {
    id: 1,
    name: "",
    questionId: "mw_interactive_100"
  }
}))

describe("CloudFileManagerClientEvent", () => {

  test('increments id with each event registered', () => {
    const clientEvent = new CloudFileManagerClientEvent("connected")
    expect(clientEvent.id).toBe(1)
    const clientEvent2 = new CloudFileManagerClientEvent("ready")
    expect(clientEvent2.id).toBe(2)
  })
})

describe("CloudFileManagerClient", () => {

  function availableProvidersIncludes(client: CloudFileManagerClient, provider: string) {
    return client.state.availableProviders.some(p => p.name === provider)
  }

  function availableProvidersAreUnique(client: CloudFileManagerClient) {
    let hasDuplicates = false
    const counts: Record<string, number> = {}
    client.state.availableProviders.forEach(p => {
      if (counts[p.name]) hasDuplicates = true
      else counts[p.name] = 1
    })
    return !hasDuplicates
  }

  test('creates a list of its providers', () => {
    const client = new CloudFileManagerClient()
    const options = {
      providers: [
        "localStorage",
        "localFile",
        "lara"
      ]
    }
    client.setAppOptions(options)
    expect(Object.keys(client.providers).length).toBe(4)
    expect(client.providers.localStorage.name).toBe('localStorage')
    expect(client.providers.localFile.name).toBe('localFile')
    expect(client.providers.lara.name).toBe('lara')
    // InteractiveApiProvider should be included when LaraProvider is specified
    expect(client.providers.interactiveApi.name).toBe('interactiveApi')
    expect(availableProvidersIncludes(client, 'localStorage')).toBe(true)
    expect(availableProvidersIncludes(client, 'localFile')).toBe(true)
    expect(availableProvidersIncludes(client, 'lara')).toBe(true)
    // InteractiveApiProvider should be included when LaraProvider is specified
    expect(availableProvidersIncludes(client, 'interactiveApi')).toBe(true)
  })

  test('only includes InteractiveApiProvider once when requested', () => {
    const client = new CloudFileManagerClient()
    const options = {
      providers: [
        "lara",
        "interactiveApi"
      ]
    }
    client.setAppOptions(options)
    expect(Object.keys(client.providers).length).toBe(2)
    expect(client.providers.lara.name).toBe('lara')
    expect(client.providers.interactiveApi.name).toBe('interactiveApi')
    expect(availableProvidersIncludes(client, 'lara')).toBe(true)
    expect(availableProvidersIncludes(client, 'interactiveApi')).toBe(true)
    // InteractiveApiProvider (or any provider) should only be added once
    expect(availableProvidersAreUnique(client)).toBe(true)
  })

  describe('Test Provider', () => {
    let client: CloudFileManagerClient
    beforeEach(() => {
      client = new CloudFileManagerClient()
      const options = {
        providers: [
          "testProvider"
        ]
      }
      client.setAppOptions(options)
    })

    test('loading provider', () => {
      expect(Object.keys(client.providers).length).toBe(1)
      expect(client.providers.testProvider.name).toBe('testProvider')
    })

    test('filtering content saves', (done) => {
      const testProvider = client.providers.testProvider

      // instead of adding or changing client functions to allow for metadata sets call into this "private" function
      // to set the current metadata in order to fake the file already having been loaded
      client._setState({metadata: {
        name: "foo.txt",
        provider: testProvider,
        overwritable: true
      } as any})

      // initial save works without filtering
      client.saveContent("foo", (content: CloudContent, metadata) => {
        expect(content.getClientContent()).toEqual("foo")

        client.appOptions.contentSaveFilter = (content: CloudContent) => {
          // beetlejuice, beetlejuice, beetlejuice
          content.content.content = "bar"
          return content
        }

        client.saveContent("foo", (content: CloudContent, metadata) => {
          expect(content.getClientContent()).toEqual("bar")

          done()
        })
      })
    })

    test('filtering content loads', (done) => {
      const testProvider = client.providers.testProvider

      // instead of adding or changing client functions to allow for metadata sets call into this "private" function
      // to set the current metadata in order to fake the file already having been loaded
      client._setState({metadata: {
        name: "foo.txt",
        provider: testProvider,
        overwritable: true
      } as any})

      // initial save works without filtering
      client.saveContent("foo", (content: CloudContent, metadata) => {
        expect(content.getClientContent()).toEqual("foo")

        // initial load works without filtering
        client.openFile(metadata, (content: CloudContent, metadata) => {
          expect(content.getClientContent()).toEqual("foo")

          client.appOptions.contentLoadFilter = (content: CloudContent) => {
            // beetlejuice, beetlejuice, beetlejuice
            content.content.content = "bar"
            return content
          }

          client.openFile(metadata, (content: CloudContent, metadata) => {
            expect(content.getClientContent()).toEqual("bar")

            done()
          })
        })
      })
    })

  })

  describe("changeLanguage", () => {
    let client: CloudFileManagerClient

    beforeEach(() => {
      client = new CloudFileManagerClient()
      client.setAppOptions({ providers: ["testProvider"] })
      client._setState({metadata: {
        name: "foo.txt",
        provider: client.providers.testProvider,
        overwritable: true
      } as any})
      client.listen((event) => {
        if (event.type === "getContent") {
          event.callback?.("file-content")
        }
      })
    })

    test("skips save when saveOnLanguageChange is false", (done) => {
      client.appOptions.saveOnLanguageChange = false
      const saveSpy = jest.spyOn(client, "save")
      const tempSaveSpy = jest.spyOn(client, "saveTempFile")
      const confirmSpy = jest.spyOn(client, "confirm")

      client.changeLanguage("fr", (lang) => {
        expect(lang).toBe("fr")
        expect(saveSpy).not.toHaveBeenCalled()
        expect(tempSaveSpy).not.toHaveBeenCalled()
        expect(confirmSpy).not.toHaveBeenCalled()
        done()
      })
    })

    test("saves and proceeds without confirm/alert dialogs on success (default)", (done) => {
      const confirmSpy = jest.spyOn(client, "confirm")
      const alertSpy = jest.spyOn(client, "alert")

      client.changeLanguage("de", (lang) => {
        expect(lang).toBe("de")
        expect(confirmSpy).not.toHaveBeenCalled()
        expect(alertSpy).not.toHaveBeenCalled()
        done()
      })
    })

    test("saves and proceeds without confirm/alert dialogs when saveOnLanguageChange is true", (done) => {
      client.appOptions.saveOnLanguageChange = true
      const saveSpy = jest.spyOn(client, "save")
      const confirmSpy = jest.spyOn(client, "confirm")
      const alertSpy = jest.spyOn(client, "alert")

      client.changeLanguage("ja", (lang) => {
        expect(lang).toBe("ja")
        expect(saveSpy).toHaveBeenCalled()
        expect(confirmSpy).not.toHaveBeenCalled()
        expect(alertSpy).not.toHaveBeenCalled()
        done()
      })
    })

    test("does not change language when save fails", (done) => {
      // force the test provider's save to report failure
      client.providers.testProvider.save = (_c: any, _m: any, cb: any) => cb?.("save failed", 500)
      jest.spyOn(client, "alert").mockImplementation()
      const langBefore = getCurrentLanguage()
      const callback = jest.fn()

      client.changeLanguage("xx-fail", callback)

      setImmediate(() => {
        expect(callback).not.toHaveBeenCalled()
        expect(getCurrentLanguage()).toBe(langBefore)
        expect(getCurrentLanguage()).not.toBe("xx-fail")
        done()
      })
    })
  })

  describe("exceptions while opening loaded content", () => {
    let client: CloudFileManagerClient
    let alert: jest.SpyInstance
    let ready: jest.SpyInstance
    let consoleError: jest.SpyInstance
    const content = () => cloudContentFactory.createEnvelopedCloudContent({ content: {} })

    beforeEach(() => {
      client = new CloudFileManagerClient()
      // invoke the alert's dismissal callback immediately
      alert = jest.spyOn(client, "alert").mockImplementation((msg: string, cb: any) => cb?.())
      ready = jest.spyOn(client, "ready").mockImplementation(() => undefined)
      consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined)
      // e.g. a host contentLoadFilter that throws
      jest.spyOn(client, "_filterLoadedContent").mockImplementation(() => {
        throw new Error("filter failed")
      })
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    test("openSharedContent alerts and signals ready", () => {
      const loadSharedContent = jest.fn((id: string, cb: any) =>
        cb(null, content(), new CloudMetadata({ filename: "shared" })))
      client.state.shareProvider = { loadSharedContent } as any
      expect(() => client.openSharedContent("1234")).not.toThrow()
      expect(loadSharedContent).toHaveBeenCalledTimes(1)
      expect(alert).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls[0][0]).toContain("filter failed")
      expect(ready).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalled()
    })

    test("openFile alerts and signals ready", () => {
      const provider = {
        can: () => true,
        load: jest.fn((md: CloudMetadata, cb: any) => cb(null, content())),
        fileOpened: jest.fn()
      }
      const metadata = new CloudMetadata({ filename: "doc", provider: provider as any })
      const callback = jest.fn()
      expect(() => client.openFile(metadata, callback)).not.toThrow()
      expect(alert).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls[0][0]).toContain("filter failed")
      expect(ready).toHaveBeenCalledTimes(1)
      expect(callback).not.toHaveBeenCalled()
      expect(provider.fileOpened).not.toHaveBeenCalled()
      expect(consoleError).toHaveBeenCalled()
    })

    test("revertToShared alerts without signaling ready again", () => {
      const loadSharedContent = jest.fn((id: string, cb: any) =>
        cb(null, content(), new CloudMetadata({ filename: "shared" })))
      client.state.shareProvider = { loadSharedContent } as any
      client.state.currentContent = cloudContentFactory.createEnvelopedCloudContent({
        content: {}, sharedDocumentUrl: "https://example.com/shared/doc.json"
      })
      const callback = jest.fn()
      expect(() => client.revertToShared(callback)).not.toThrow()
      expect(loadSharedContent).toHaveBeenCalledTimes(1)
      expect(alert).toHaveBeenCalledTimes(1)
      expect(alert.mock.calls[0][0]).toContain("filter failed")
      // reverting happens after startup, so the client is already ready
      expect(ready).not.toHaveBeenCalled()
      expect(callback).not.toHaveBeenCalled()
      expect(consoleError).toHaveBeenCalled()
    })
  })

  describe("saveCopiedFile", () => {
    test("explains a failed copy in plain text with numbered steps", () => {
      const client = new CloudFileManagerClient()
      const alert = jest.spyOn(client, "alert").mockImplementation(() => undefined)
      const setItem = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full") })
      client.saveCopiedFile("{}", "Doc", jest.fn())
      setItem.mockRestore()
      expect(alert).toHaveBeenCalledTimes(1)
      const [message, title] = alert.mock.calls[0]
      expect(title).toBe("Copy Error")
      expect(message).toContain("local storage.\n\nTo copy this file")
      expect(message).toContain("steps:\n\n1. Save the document.\n2. Duplicate it")
      expect(message).not.toMatch(/[<>]/)
    })
  })

  describe("getCurrentUrl", () => {
    let location: Location
    let client: CloudFileManagerClient

    beforeAll(() => {
      location = window.location
      delete window.location
    })
    beforeEach(() => {
      client = new CloudFileManagerClient()
    })
    afterAll(() => {
      window.location = location
    })
    test("without query or hash string", () => {
      window.location = {
        origin: "https://example.com",
        pathname: "/foo",
        search: ""
      } as any
      expect(client.getCurrentUrl()).toEqual("https://example.com/foo")
    })
    test("with query but no hash string", () => {
      window.location = {
        origin: "https://example.com",
        pathname: "/foo",
        search: "?bar=baz"
      } as any
      expect(client.getCurrentUrl()).toEqual("https://example.com/foo?bar=baz")
    })
    test("without query but with hash string", () => {
      window.location = {
        origin: "https://example.com",
        pathname: "/foo",
        search: ""
      } as any
      expect(client.getCurrentUrl("#bang=boom")).toEqual("https://example.com/foo#bang=boom")
    })
    test("with query and hash string", () => {
      window.location = {
        origin: "https://example.com",
        pathname: "/foo",
        search: "?bar=baz"
      } as any
      expect(client.getCurrentUrl("#bang=boom")).toEqual("https://example.com/foo?bar=baz#bang=boom")
    })
  })

  describe("signing in again from the authorize prompt", () => {
    // A provider whose sign-in reports the given result.
    const mockProvider = (authorized: boolean) => ({
      authorize: jest.fn((callback: (authorized: boolean) => void) => callback(authorized)),
      openSaved: jest.fn()
    }) as any

    let client: CloudFileManagerClient
    let ready: jest.Mock
    beforeEach(() => {
      client = new CloudFileManagerClient()
      // the user accepts the authorize prompt
      jest.spyOn(client, "confirm").mockImplementation((message: any, callback: any) => callback())
      ready = jest.fn()
      client.listen(event => { if (event.type === "ready") ready() })
      window.location.hash = "#file=googleDrive:file-id"
    })

    afterEach(() => {
      window.location.hash = ""
    })

    it.each([true, false])("retries the save only if the user signs in (signed in: %s)", (authorized) => {
      const provider = mockProvider(authorized)
      client.state.metadata = new CloudMetadata({ type: CloudMetadata.File, provider })
      const saveFile = jest.spyOn(client, "saveFile").mockImplementation(() => undefined)

      client.confirmAuthorizeAndSave("content")

      expect(provider.authorize).toHaveBeenCalled()
      expect(saveFile).toHaveBeenCalledTimes(authorized ? 1 : 0)
    })

    it.each([true, false])("retries the open only if the user signs in (signed in: %s)", (authorized) => {
      const provider = mockProvider(authorized)

      client.confirmAuthorizeAndOpen(provider, { id: "file-id" })

      expect(provider.authorize).toHaveBeenCalled()
      expect(provider.openSaved).toHaveBeenCalledTimes(authorized ? 1 : 0)
    })

    // so a retried save that fails for another reason doesn't leave autosave off
    it("resumes autosave once the user signs in to save", () => {
      const metadata = new CloudMetadata({ type: CloudMetadata.File, provider: mockProvider(true) })
      metadata.autoSaveDisabled = true
      client.state.metadata = metadata
      jest.spyOn(client, "saveFile").mockImplementation(() => undefined)

      client.confirmAuthorizeAndSave("content")

      expect(metadata.autoSaveDisabled).toBeFalsy()
    })

    // Refusing in Google's popup ends the same way as declining the authorize prompt.
    it("disconnects the document when the user doesn't sign in to save", () => {
      const provider = mockProvider(false)
      const metadata = new CloudMetadata({ type: CloudMetadata.File, provider })
      client.state.metadata = metadata

      client.confirmAuthorizeAndSave("content")

      expect(metadata.provider).toBeNull()
      expect(window.location.hash).toBe("")
      expect(ready).toHaveBeenCalled()
    })

    it("stops opening, and reports ready, when the user doesn't sign in to open", () => {
      const provider = mockProvider(false)

      client.confirmAuthorizeAndOpen(provider, { id: "file-id" })

      expect(window.location.hash).toBe("")
      expect(ready).toHaveBeenCalled()
    })
  })

  describe("saving when the user is no longer signed in", () => {
    // e.g. Google Drive after the user's sign-in expires
    const signedOutProvider = () => ({
      authorized: jest.fn((callback: (authorized: boolean) => void) => callback(false)),
      isAuthorizationRequired: () => true,
      can: () => true
    }) as any

    let client: CloudFileManagerClient
    let confirm: jest.SpyInstance
    beforeEach(() => {
      client = new CloudFileManagerClient()
      // the authorize prompt stays open
      confirm = jest.spyOn(client, "confirm").mockImplementation(() => undefined)
      client.state.metadata = new CloudMetadata({ type: CloudMetadata.File, provider: signedOutProvider() })
      client.state.dirty = true
    })

    it("asks the user to sign in, and doesn't autosave while the prompt is open", () => {
      expect(client.shouldAutoSave()).toBeTruthy()

      client.saveContent("content")

      expect(confirm).toHaveBeenCalledWith(expect.anything(), expect.any(Function), expect.any(Function),
                                           "authorize-save")
      expect(client.shouldAutoSave()).toBeFalsy()
    })

    it.each([401, 403, 404])("asks the user to sign in, and doesn't autosave while the prompt is open, " +
                            "when a save fails with %d", (statusCode) => {
      const provider = {
        authorized: jest.fn((callback: (authorized: boolean) => void) => callback(true)),
        isAuthorizationRequired: () => true,
        can: () => true,
        save: jest.fn((content: any, metadata: any, callback: any) => callback("error", statusCode))
      } as any
      client.appOptions = {}
      client.state.metadata = new CloudMetadata({ type: CloudMetadata.File, provider })
      expect(client.shouldAutoSave()).toBeTruthy()

      client.saveContent("content")

      expect(provider.save).toHaveBeenCalled()
      expect(confirm).toHaveBeenCalledWith(expect.anything(), expect.any(Function), expect.any(Function),
                                           "authorize-save")
      expect(client.isSaveInProgress()).toBe(false)
      expect(client.shouldAutoSave()).toBeFalsy()
    })
  })

  describe("importDataDialog", () => {
    it("passes the import settings to the UI and the imported data to the callback", () => {
      const client = new CloudFileManagerClient()
      const importDataDialog = jest.spyOn(client._ui, "importDataDialog").mockImplementation(() => undefined)
      const importedData = jest.fn()
      client.listen(event => { if (event.type === "importedData") importedData(event.data) })
      const callback = jest.fn()
      client.importDataDialog(callback, { hideUrl: true })
      expect(importDataDialog).toHaveBeenCalledWith(expect.any(Function), { hideUrl: true })
      const data = { file: { name: "image.png" }, via: "select" }
      importDataDialog.mock.calls[0][0](data)
      expect(importedData).toHaveBeenCalledWith(data)
      expect(callback).toHaveBeenCalledWith(data)
    })
  })
})
