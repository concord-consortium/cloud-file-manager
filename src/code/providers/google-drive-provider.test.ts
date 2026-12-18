import { fireEvent, render, screen } from "@testing-library/react"
import { createCFMTestClient } from "../../test/test-utils"
import GoogleDriveProvider from "./google-drive-provider"
import { CloudMetadata } from "./provider-interface"
import tr from "../utils/translate"

describe('GoogleDriveProvider', () => {

  const clientId = 'mockClientId'
  const apiKey = 'mockApiKey'
  const appId = 'mockAppId'

  const client = createCFMTestClient()
  const g = global as any

  // let pending promise callbacks run
  const flush = () => new Promise(resolve => setTimeout(resolve, 0))

  it('should throw exception without credentials', () => {
    expect(() => new GoogleDriveProvider({} as any, client)).toThrow()
    expect(() => new GoogleDriveProvider({ clientId } as any, client)).toThrow()
    expect(() => new GoogleDriveProvider({ apiKey } as any, client)).toThrow()
    expect(() => new GoogleDriveProvider({ clientId, apiKey, appId }, client)).not.toThrow()
  })

  it('should load the google API only once', () => {
    const provider = new GoogleDriveProvider({ clientId, apiKey, appId }, client)
    const promise1 = GoogleDriveProvider.apiLoadPromise
    const promise2 = provider.waitForAPILoad()
    expect(promise1).toBe(promise2)
    const promise3 = provider.waitForAPILoad()
    expect(promise1).toBe(promise3)
    expect(promise2).toBe(promise3)
  })

  describe('authorization', () => {
    const token = { access_token: 'mock-access-token' }
    const gapiToken = { access_token: 'gapi-access-token' }

    let savedApiLoadPromise: Promise<unknown>
    let provider: GoogleDriveProvider
    let userinfoGet: jest.Mock
    let confirmDialog: jest.SpyInstance

    // Simulate Google Identity Services delivering a token response to the provider.
    const receiveToken = async (tokenResponse: any = token) => {
      await flush()
      provider.tokenClient.callback(tokenResponse)
      await flush()
    }

    // Mock what the Google Drive tab needs to render and build a Picker, in which every
    // builder and view method is a chainable no-op. Returns the IntersectionObserver to restore.
    const installPickerMocks = () => {
      const savedIntersectionObserver = g.IntersectionObserver
      g.IntersectionObserver = jest.fn(() => ({ observe: jest.fn(), unobserve: jest.fn() }))
      const chainable = () => {
        const proxy: any = new Proxy({}, {
          get: (target: any, prop) => target[prop] ?? (target[prop] = jest.fn(() => proxy))
        })
        return proxy
      }
      g.google.picker = {
        DocsView: jest.fn(() => chainable()),
        PickerBuilder: jest.fn(() => chainable()),
        ViewId: { DOCS: 'docs' },
        DocsViewMode: { LIST: 'list' }
      }
      provider.readableMimetypes = ['application/json']
      return savedIntersectionObserver
    }

    const lastConfirmDialog = () => confirmDialog.mock.calls[confirmDialog.mock.calls.length - 1][0]

    // Simulate the user clicking the sign-in button in the confirm dialog.
    const confirmSignIn = async () => {
      lastConfirmDialog().callback()
      await flush()
      expect(provider.tokenClient.requestAccessToken).toHaveBeenCalled()
      await receiveToken()
    }

    // Simulate the user dismissing the confirm dialog (Escape, its close button, or a click outside).
    const dismissSignIn = async () => {
      lastConfirmDialog().rejectCallback?.()
      await flush()
    }

    beforeEach(async () => {
      // Treat the Google scripts as loaded, so no script elements are added.
      savedApiLoadPromise = GoogleDriveProvider.apiLoadPromise
      GoogleDriveProvider.apiLoadPromise = Promise.resolve()

      userinfoGet = jest.fn(() => Promise.resolve({ result: { name: 'Test User' } }))
      g.gapi = {
        client: {
          // gapi.client holds a token whether or not the provider has stored one.
          getToken: jest.fn(() => gapiToken),
          setToken: jest.fn(),
          oauth2: { userinfo: { get: userinfoGet } },
          drive: {
            files: {
              get: jest.fn(() => ({
                execute: (cb: (file: any) => void) => cb({
                  id: 'file-id', name: 'doc.json', mimeType: 'application/json', capabilities: { canEdit: true }
                })
              }))
            }
          }
        }
      }
      g.google = { accounts: { oauth2: { hasGrantedAllScopes: jest.fn(() => true) } } }

      confirmDialog = jest.spyOn(client, 'confirmDialog').mockImplementation(() => undefined)

      provider = new GoogleDriveProvider({ clientId, apiKey, appId }, client)
      provider.tokenClient = { requestAccessToken: jest.fn() }
      // let the provider record that the API has loaded
      await flush()
    })

    afterEach(() => {
      GoogleDriveProvider.apiLoadPromise = savedApiLoadPromise
      confirmDialog.mockRestore()
      delete g.gapi
      delete g.google
    })

    it('stores the token and the user, then reports success', async () => {
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken()

      expect(provider.authToken).toBe(token)
      expect(provider.user).toEqual({ name: 'Test User' })
      expect(authCallback).toHaveBeenCalledWith(true)
    })

    it('reports not signed in when Google holds a token the provider has not stored', () => {
      expect(provider.authToken).toBeNull()
      expect(provider.authorized(undefined)).toBe(false)
    })

    it('stores the token before the user name arrives', async () => {
      userinfoGet.mockReturnValue(new Promise(() => undefined))
      provider.authorize(jest.fn())
      await receiveToken()

      expect(provider.authToken).toBe(token)
      expect(provider.authorized(undefined)).toBe(true)
    })

    it('waits for the user name before reporting success', async () => {
      let resolveUserinfo: (value: any) => void = () => undefined
      userinfoGet.mockReturnValue(new Promise(resolve => { resolveUserinfo = resolve }))
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken()
      expect(authCallback).not.toHaveBeenCalled()

      resolveUserinfo({ result: { name: 'Test User' } })
      await flush()
      expect(authCallback).toHaveBeenCalledWith(true)
    })

    it('reports success to the caller that started sign-in, once, even if another caller asks meanwhile', async () => {
      let resolveUserinfo: (value: any) => void = () => undefined
      userinfoGet.mockReturnValue(new Promise(resolve => { resolveUserinfo = resolve }))
      const signInCallback = jest.fn()
      provider.authorize(signInCallback)
      await receiveToken()

      const laterCallback = jest.fn()
      provider.authorized(laterCallback)
      resolveUserinfo({ result: { name: 'Test User' } })
      await flush()

      expect(signInCallback).toHaveBeenCalledTimes(1)
      expect(laterCallback).toHaveBeenCalledTimes(1)
    })

    it('reports success when the user name API has not loaded yet', async () => {
      delete g.gapi.client.oauth2
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken()

      expect(provider.authToken).toBe(token)
      expect(authCallback).toHaveBeenCalledWith(true)
    })

    it('stays signed out when the token response is an error', async () => {
      provider.authorize(jest.fn())
      await receiveToken({ error: 'access_denied' })

      expect(provider.authToken).toBeNull()
      expect(provider.authorized(undefined)).toBe(false)
    })

    it('stays signed out when the user does not grant every scope', async () => {
      g.google.accounts.oauth2.hasGrantedAllScopes.mockReturnValue(false)
      provider.authorize(jest.fn())
      await receiveToken()

      expect(provider.authToken).toBeNull()
      expect(provider.authorized(undefined)).toBe(false)
    })

    it('reports not signed in when the user dismisses the sign-in prompt, after the prompt closes', async () => {
      const authCallback = jest.fn()
      provider.authorized(authCallback, { forceAuthorization: true })
      // The client may open another prompt in response, which the closing prompt would otherwise clear.
      lastConfirmDialog().rejectCallback?.()
      expect(authCallback).not.toHaveBeenCalled()

      await flush()
      expect(authCallback).toHaveBeenCalledWith(false)
    })

    describe('when the user name never arrives', () => {
      // run pending promise callbacks without relying on (fake) timers
      const flushMicrotasks = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }

      beforeEach(() => { jest.useFakeTimers() })
      afterEach(() => { jest.useRealTimers() })

      it('reports success after a short wait, once', async () => {
        let resolveUserinfo: (value: any) => void = () => undefined
        userinfoGet.mockReturnValue(new Promise(resolve => { resolveUserinfo = resolve }))
        const authCallback = jest.fn()
        provider.authorize(authCallback)
        await flushMicrotasks()
        provider.tokenClient.callback(token)
        await flushMicrotasks()
        expect(authCallback).not.toHaveBeenCalled()

        jest.advanceTimersByTime(GoogleDriveProvider.USER_NAME_WAIT_MS)
        await flushMicrotasks()
        expect(authCallback).toHaveBeenCalledWith(true)

        // a name that arrives late is still stored, without reporting success again
        resolveUserinfo({ result: { name: 'Test User' } })
        await flushMicrotasks()
        expect(provider.user).toEqual({ name: 'Test User' })
        expect(authCallback).toHaveBeenCalledTimes(1)
      })
    })

    it('reports not signed in when the token response is an error', async () => {
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken({ error: 'access_denied' })

      expect(authCallback).toHaveBeenCalledWith(false)
    })

    it('reports not signed in when the user does not grant every scope', async () => {
      g.google.accounts.oauth2.hasGrantedAllScopes.mockReturnValue(false)
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken()

      expect(authCallback).toHaveBeenCalledWith(false)
    })

    it('stores the token and reports success when fetching the user name fails', async () => {
      userinfoGet.mockImplementation(() => Promise.reject(new Error('userinfo failed')))
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await receiveToken()

      expect(provider.authToken).toBe(token)
      expect(provider.user).toBeNull()
      expect(authCallback).toHaveBeenCalledWith(true)
    })

    describe('loading a file without a token', () => {
      const xhrSetRequestHeader = jest.fn()
      const xhrSend = jest.fn()
      let savedXHR: typeof XMLHttpRequest

      beforeEach(() => {
        savedXHR = g.XMLHttpRequest
        g.XMLHttpRequest = jest.fn(() => {
          const xhr: any = { open: jest.fn(), setRequestHeader: xhrSetRequestHeader }
          // the file download succeeds as soon as it is sent
          xhr.send = (...args: any[]) => {
            xhrSend(...args)
            Object.assign(xhr, { status: 200, responseText: '{}' })
            xhr.onload()
          }
          return xhr
        })
        xhrSend.mockClear()
        xhrSetRequestHeader.mockClear()
      })

      afterEach(() => {
        g.XMLHttpRequest = savedXHR
      })

      const fileMetadata = () => new CloudMetadata({
        type: CloudMetadata.File, provider, providerData: { id: 'file-id' }
      })

      it('asks the user to sign in instead of throwing', async () => {
        const callback = jest.fn()
        await provider.load(fileMetadata(), callback)
        await flush()

        expect(confirmDialog).toHaveBeenCalled()
        expect(xhrSend).not.toHaveBeenCalled()
        expect(callback).not.toHaveBeenCalled()
      })

      it('loads the file once the user signs in', async () => {
        const callback = jest.fn()
        await provider.load(fileMetadata(), callback)
        await flush()
        await confirmSignIn()

        expect(xhrSetRequestHeader).toHaveBeenCalledWith('Authorization', `Bearer ${token.access_token}`)
        expect(xhrSend).toHaveBeenCalledTimes(1)
        expect(callback).toHaveBeenCalledTimes(1)
        expect(callback.mock.calls[0][0]).toBeNull()
      })

      it('reports an error when the user signs in without granting every scope', async () => {
        g.google.accounts.oauth2.hasGrantedAllScopes.mockReturnValue(false)
        const callback = jest.fn()
        await provider.load(fileMetadata(), callback)
        await flush()
        await confirmSignIn()

        expect(xhrSend).not.toHaveBeenCalled()
        expect(callback).toHaveBeenCalledTimes(1)
        expect(callback.mock.calls[0][0]).toEqual(expect.any(String))
      })

      it('reports an error when the user dismisses the sign-in prompt', async () => {
        const callback = jest.fn()
        await provider.load(fileMetadata(), callback)
        await flush()
        await dismissSignIn()

        expect(xhrSend).not.toHaveBeenCalled()
        expect(callback).toHaveBeenCalledTimes(1)
        expect(callback.mock.calls[0][0]).toEqual(expect.any(String))
      })
    })

    describe('the Google Picker stacking order', () => {
      const pickerElements: HTMLElement[] = []
      let savedAppOptions: any

      beforeEach(() => {
        savedAppOptions = client.appOptions
      })

      afterEach(() => {
        client.appOptions = savedAppOptions
        pickerElements.splice(0).forEach(el => el.remove())
        document.getElementById('cfm-google-picker-z-index')?.remove()
      })

      // The app's options are known when the provider is created, before any Picker opens.
      const createProvider = (modalZIndex?: { dialog?: number, alert?: number }) => {
        client.appOptions = { ui: { modalZIndex } }
        return new GoogleDriveProvider({ clientId, apiKey, appId }, client)
      }

      // Add an element the way the Picker does: a direct child of body with the
      // "picker" class, gaining its identifying class later.
      const addPickerElement = (className: string) => {
        const el = document.createElement('div')
        el.className = 'picker'
        document.body.appendChild(el)
        pickerElements.push(el)
        el.classList.add(className)
        return el
      }

      // the style rules that apply to the element
      const rulesFor = (el: HTMLElement) => Array.from(document.styleSheets)
        .flatMap(sheet => Array.from(sheet.cssRules) as CSSStyleRule[])
        .filter(rule => el.matches(rule.selectorText))

      const zIndexOf = (el: HTMLElement) => window.getComputedStyle(el).zIndex

      it("raises the Picker above the app's alerts", () => {
        createProvider({ dialog: 1450, alert: 1460 })
        const backdrop = addPickerElement('picker-dialog-bg')
        const dialog = addPickerElement('picker-dialog')

        expect(zIndexOf(backdrop)).toBe('1470')
        expect(zIndexOf(dialog)).toBe('1471')
      })

      it("marks its z-index rules important, so they override a z-index Google sets inline", () => {
        // jsdom lets inline styles win regardless of priority, so check the priority itself.
        createProvider({ dialog: 1450, alert: 1460 })
        const elements = [addPickerElement('picker-dialog-bg'), addPickerElement('picker-dialog')]

        elements.forEach(el => {
          const zIndexRules = rulesFor(el).filter(rule => rule.style.getPropertyValue('z-index'))
          expect(zIndexRules.length).toBeGreaterThan(0)
          zIndexRules.forEach(rule => expect(rule.style.getPropertyPriority('z-index')).toBe('important'))
        })
      })

      it("writes a single style element however many providers are created", () => {
        createProvider({ dialog: 1450, alert: 1460 })
        createProvider({ dialog: 1450, alert: 1460 })

        expect(document.querySelectorAll('#cfm-google-picker-z-index')).toHaveLength(1)
      })

      it("never lowers the Picker below a level another provider asked for", () => {
        createProvider({ dialog: 1450, alert: 1460 })
        createProvider()
        const dialog = addPickerElement('picker-dialog')

        expect(zIndexOf(dialog)).toBe('1471')
      })

      // so the Picker keeps whatever z-index Google gives it
      it("leaves the Picker's z-index to Google when the app's alerts are already below it", () => {
        createProvider()
        const elements = [addPickerElement('picker-dialog-bg'), addPickerElement('picker-dialog')]

        elements.forEach(el => {
          expect(rulesFor(el).filter(rule => rule.style.getPropertyValue('z-index'))).toHaveLength(0)
        })
      })
    })

    describe('the Google Drive tab without a token', () => {
      let savedIntersectionObserver: any

      beforeEach(() => {
        savedIntersectionObserver = installPickerMocks()
      })

      afterEach(() => {
        g.IntersectionObserver = savedIntersectionObserver
      })

      const renderOpenTab = () => render(provider.renderFileDialogTabView({
        dialog: { action: 'openFile' }, provider, client: { state: {}, appOptions: {} },
        onConfirm: jest.fn(), onCancel: jest.fn()
      }) as any)

      it('asks the user to sign in instead of opening the picker', () => {
        renderOpenTab()
        fireEvent.click(screen.getByTestId('cfm-google-drive-open-panel-reopen-button'))

        expect(confirmDialog).toHaveBeenCalled()
        expect(g.google.picker.PickerBuilder).not.toHaveBeenCalled()
      })

      it('opens the picker once the user signs in', async () => {
        renderOpenTab()
        fireEvent.click(screen.getByTestId('cfm-google-drive-open-panel-reopen-button'))
        await confirmSignIn()

        expect(g.google.picker.PickerBuilder).toHaveBeenCalled()
      })
    })
  })

  describe('loading the Google scripts', () => {
    const GIS_SRC = 'https://accounts.google.com/gsi/client'
    const GAPI_SRC = 'https://apis.google.com/js/api.js'

    let saved: { gis: Promise<unknown>, gapi: Promise<unknown>, api: Promise<unknown> }
    let provider: GoogleDriveProvider
    let initTokenClient: jest.Mock
    let discoveryLoad: jest.Mock

    // the script element the provider added most recently for a URL
    const lastScript = (src: string) => {
      const scripts = Array.from(document.head.querySelectorAll(`script[src="${src}"]`)) as HTMLScriptElement[]
      return scripts[scripts.length - 1]
    }
    const fireLoad = (src: string) => (lastScript(src).onload as any)()
    const fireError = (src: string) => (lastScript(src).onerror as any)()

    // what each Google script defines when it loads normally
    const defineGoogle = () => {
      g.google = { accounts: { oauth2: { initTokenClient } } }
    }
    const defineGapi = () => {
      g.gapi = {
        load: jest.fn((name: string, config: any) => config.callback()),
        client: { init: jest.fn(() => Promise.resolve()), load: discoveryLoad, setToken: jest.fn() }
      }
    }

    const loadBoth = async () => {
      defineGoogle()
      defineGapi()
      fireLoad(GIS_SRC)
      fireLoad(GAPI_SRC)
      await flush()
    }

    beforeEach(() => {
      saved = {
        gis: GoogleDriveProvider.gisLoadPromise,
        gapi: GoogleDriveProvider.gapiLoadPromise,
        api: GoogleDriveProvider.apiLoadPromise
      }
      GoogleDriveProvider.gisLoadPromise = null
      GoogleDriveProvider.gapiLoadPromise = null
      GoogleDriveProvider.apiLoadPromise = null
      delete g.google
      delete g.gapi
      initTokenClient = jest.fn((config: any) => ({ config, requestAccessToken: jest.fn() }))
      discoveryLoad = jest.fn(() => Promise.resolve())
      provider = new GoogleDriveProvider({ clientId, apiKey, appId }, client)
    })

    afterEach(() => {
      GoogleDriveProvider.gisLoadPromise = saved.gis
      GoogleDriveProvider.gapiLoadPromise = saved.gapi
      GoogleDriveProvider.apiLoadPromise = saved.api
      delete g.google
      delete g.gapi
    })

    it('is loaded once both scripts have set up', async () => {
      await loadBoth()

      expect(provider.apiLoadState).toBe('loaded')
      expect(initTokenClient).toHaveBeenCalled()
    })

    it("waits for the Drive and OAuth2 API descriptions before it's loaded", async () => {
      const finishDiscovery: Array<() => void> = []
      discoveryLoad.mockImplementation(() => new Promise<void>(resolve => { finishDiscovery.push(resolve) }))
      await loadBoth()
      expect(finishDiscovery).toHaveLength(2)
      finishDiscovery[0]()
      await flush()
      expect(provider.apiLoadState).toBe('not-loaded')

      finishDiscovery[1]()
      await flush()
      expect(provider.apiLoadState).toBe('loaded')
    })

    it("fails without throwing when the sign-in script loads but doesn't set up google.accounts", async () => {
      g.google = {}
      expect(() => fireLoad(GIS_SRC)).not.toThrow()
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    it('fails without throwing when setting up the sign-in client throws', async () => {
      initTokenClient.mockImplementation(() => { throw new Error('initTokenClient failed') })
      defineGoogle()
      expect(() => fireLoad(GIS_SRC)).not.toThrow()
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    it('fails when the sign-in script fails to load', async () => {
      fireError(GIS_SRC)
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    it("fails without throwing when the API script loads but doesn't define gapi.load", async () => {
      g.gapi = {}
      expect(() => fireLoad(GAPI_SRC)).not.toThrow()
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    // gapi.load given a module that fails to load: with a settings object, Google calls the named
    // handler; with a bare callback, Google has nowhere to report the failure and calls nothing.
    const failModuleLoad = (handler: 'onerror' | 'ontimeout') => {
      defineGapi()
      g.gapi.load = jest.fn((name: string, config: any) => {
        if (typeof config === 'object') config[handler]()
      })
    }

    it("fails when a Google API module doesn't load", async () => {
      failModuleLoad('onerror')
      fireLoad(GAPI_SRC)
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    it('fails when a Google API module takes too long to load', async () => {
      failModuleLoad('ontimeout')
      fireLoad(GAPI_SRC)
      await flush()

      expect(provider.apiLoadState).toBe('errored')
      expect(g.gapi.load.mock.calls[0][1].timeout).toBeGreaterThan(0)
    })

    it('fails without throwing when setting up an API module throws', async () => {
      defineGapi()
      // setting up the client module throws, because gapi.client is missing
      delete g.gapi.client
      // Google calls each module's callback later, outside the script's load handler.
      const thrown: unknown[] = []
      g.gapi.load = jest.fn((name: string, config: any) => setTimeout(() => {
        try { config.callback() } catch (e) { thrown.push(e) }
      }))
      fireLoad(GAPI_SRC)
      for (let i = 0; i < 3; i++) await flush()

      expect(thrown).toEqual([])
      expect(provider.apiLoadState).toBe('errored')
    })

    it('fails when the API script fails to load', async () => {
      fireError(GAPI_SRC)
      await flush()

      expect(provider.apiLoadState).toBe('errored')
    })

    it("fails when an API description doesn't load", async () => {
      discoveryLoad.mockImplementation(() => Promise.reject(new Error('API discovery response missing required fields.')))
      await loadBoth()

      expect(provider.apiLoadState).toBe('errored')
    })

    it('reports not signed in when the sign-in popup is closed or blocked', async () => {
      await loadBoth()
      const authCallback = jest.fn()
      provider.authorize(authCallback)
      await flush()

      initTokenClient.mock.calls[0][0].error_callback({ type: 'popup_closed' })
      expect(authCallback).toHaveBeenCalledWith(false)
    })

    // e.g. opening a Drive document from a link, which can't succeed once loading fails
    describe('when sign-in is required but loading fails', () => {
      let alert: jest.SpyInstance
      let confirmDialog: jest.SpyInstance
      let ready: jest.SpyInstance

      beforeEach(() => {
        alert = jest.spyOn(client, 'alert').mockImplementation(() => undefined)
        confirmDialog = jest.spyOn(client, 'confirmDialog').mockImplementation(() => undefined)
        ready = jest.spyOn(client, 'ready').mockImplementation(() => undefined)
      })

      afterEach(() => {
        alert.mockRestore()
        confirmDialog.mockRestore()
        ready.mockRestore()
      })

      // the user closes the alert, which then reports that the client is ready
      const closeAlert = () => alert.mock.calls[0][1]()

      it('shows the connection error instead of asking the user to sign in', async () => {
        fireError(GIS_SRC)
        await flush()
        const authCallback = jest.fn()
        provider.authorized(authCallback, { forceAuthorization: true })

        expect(confirmDialog).not.toHaveBeenCalled()
        expect(alert).toHaveBeenCalledWith(tr('~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE'), expect.any(Function))
        closeAlert()
        expect(ready).toHaveBeenCalled()
        expect(authCallback).not.toHaveBeenCalled()
      })

      it('shows the connection error when loading fails after the user asks to sign in', async () => {
        const authCallback = jest.fn()
        provider.authorize(authCallback)
        fireError(GIS_SRC)
        await flush()

        expect(alert).toHaveBeenCalledWith(tr('~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE'), expect.any(Function))
        closeAlert()
        expect(ready).toHaveBeenCalled()
        expect(authCallback).not.toHaveBeenCalled()
      })
    })

    it('reports a failed load once to each caller that was waiting for it', async () => {
      const first = jest.fn()
      const second = jest.fn()
      provider.authorized(first)
      provider.authorized(second)
      fireError(GIS_SRC)
      await flush()

      expect(first.mock.calls).toEqual([[false]])
      expect(second.mock.calls).toEqual([[false]])
    })

    describe('when the scripts fail to load', () => {
      beforeEach(async () => {
        fireError(GIS_SRC)
        await flush()
      })

      it('reports not signed in', async () => {
        const authCallback = jest.fn()
        provider.authorized(authCallback)
        await flush()

        expect(authCallback).toHaveBeenCalledWith(false)
      })

      it('reports an error when loading a file', async () => {
        const callback = jest.fn()
        provider.load(new CloudMetadata({ type: CloudMetadata.File, provider, providerData: { id: 'file-id' } }), callback)
        await flush()

        expect(callback).toHaveBeenCalledWith(expect.any(String))
      })

      it('reports an error when saving a file', async () => {
        const callback = jest.fn()
        provider.save('content', new CloudMetadata({ type: CloudMetadata.File, provider, name: 'doc.json' }), callback)
        await flush()

        expect(callback).toHaveBeenCalledWith(expect.any(String))
      })

      it('reports an error when removing or renaming a file', async () => {
        const metadata = new CloudMetadata({ type: CloudMetadata.File, provider, providerData: { id: 'file-id' } })
        const removeCallback = jest.fn()
        const renameCallback = jest.fn()
        provider.remove(metadata, removeCallback)
        provider.rename(metadata, 'new name', renameCallback)
        await flush()

        expect(removeCallback).toHaveBeenCalledWith(expect.any(String))
        expect(renameCallback).toHaveBeenCalledWith(expect.any(String))
      })
    })

    it('shows the connection error in the sign-in panel when loading fails after the panel opens', async () => {
      render(provider.renderAuthorizationDialog() as any)
      expect(screen.getByTestId('cfm-google-drive-auth-connecting')).toBeInTheDocument()

      fireError(GAPI_SRC)
      await flush()

      expect(screen.getByTestId('cfm-google-drive-auth-error')).toBeInTheDocument()
    })
  })
})
