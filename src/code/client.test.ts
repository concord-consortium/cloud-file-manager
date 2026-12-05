import {CloudFileManagerClient, CloudFileManagerClientEvent} from "./client"
import { CloudContent } from "./providers/provider-interface"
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
