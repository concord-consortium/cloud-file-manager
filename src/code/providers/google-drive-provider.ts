import React from 'react'
import ReactDOMFactories from 'react-dom-factories'
import { CFMGoogleDriveProviderOptions } from '../app-options'
import { CloudFileManagerClient } from '../client'
import { createReactClassFactory } from '../create-react-factory'
import tr, { getDefaultLang } from '../utils/translate'
import { resolveModalZIndex } from '../views/modal-z-index'
import { providerTestIdName, withTestId } from '../utils/testids'
import {
  AuthorizedOptions,
  cloudContentFactory, CloudMetadata, ECapabilities, ICloudFileTypes, ProviderCloseCallback, ProviderInterface,
  ProviderLoadCallback, ProviderRemoveCallback, ProviderSaveCallback
} from './provider-interface'

enum ELoadState {
  notLoaded = "not-loaded",
  loaded = "loaded",
  errored = "errored",
  missingScopes = "missing-scopes"
}

enum EDriveType {
  none = "none",
  myDrive = "my-drive",
  sharedWithMe = "shared-with-me",
  sharedDrives = "shared-drives"
}

const OpenSavedParamDelimiter = ";"

type OnAuthorizationChangeCallback = (authorized: boolean) => void

let setGoogleDriveAuthorizationDialogState: undefined | ((newState: any) => void) = undefined

const { div, button, span, strong, input } = ReactDOMFactories

/**
 * Prevent React Aria's Modal from making the Google Picker inert.
 *
 * This is a known issue with React Aria modals and third-party overlays:
 * https://github.com/adobe/react-spectrum/issues/8784
 * A fix is in progress (https://github.com/adobe/react-spectrum/pull/8796)
 * but not yet released, so we work around it here.
 *
 * IMPLEMENTATION NOTE: This workaround relies on internal implementation
 * details of both React Aria and the Google Picker API that may change:
 *
 * - React Aria's ariaHideOutside (in @react-aria/overlays) uses a
 *   MutationObserver to set `inert` on new elements added to the DOM
 *   outside the modal scope. It exempts elements with the attribute
 *   `data-react-aria-top-layer`, which is an internal mechanism for
 *   React Aria's own overlay stacking (e.g. toasts, nested modals).
 *
 * - The Google Picker renders its overlay as direct children of <body>
 *   with the CSS class "picker" (plus obfuscated classes). The more
 *   recognizable classes "picker-dialog" and "picker-dialog-bg" are
 *   added asynchronously after initial insertion, so we must match on
 *   the "picker" class which is present from the start.
 *
 * We use our own MutationObserver (started before picker.setVisible) to
 * catch picker elements the moment they appear, mark them with
 * `data-react-aria-top-layer` (so React Aria's focus scope, interact-
 * outside, and aria-hide logic treat them as part of the modal stack),
 * and remove `inert` in case React Aria's observer fired first.
 */
function watchForGooglePickerOverlay(): MutationObserver {

  const isPickerElement = (el: Element) =>
    el.classList.contains('picker') && el.parentElement === document.body

  const markElement = (el: Element) => {
    el.setAttribute('data-react-aria-top-layer', 'true')
    if (el instanceof HTMLElement) {
      el.inert = false
    }
  }

  // Mark any picker elements that already exist (e.g. reopen scenario).
  document.body.querySelectorAll(':scope > .picker').forEach(markElement)

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLElement) {
          if (isPickerElement(node)) {
            markElement(node)
          }
          // Also check children in case they're wrapped.
          node.querySelectorAll('.picker').forEach(child => {
            if (isPickerElement(child)) {
              markElement(child)
            }
          })
        }
      }
    }
  })

  observer.observe(document.body, { childList: true, subtree: true })
  return observer
}

// Google's own z-index for the Picker's backdrop; its dialog sits one above.
const kGooglePickerZIndex = 1000
const kGooglePickerZIndexStyleId = 'cfm-google-picker-z-index'

/**
 * Keep the Google Picker in front of CFM's dialogs and alerts when the app raises
 * them (ui.modalZIndex) past Google's own z-index. Never lowers the Picker.
 *
 * This uses a stylesheet rule rather than an inline style because the Picker adds
 * its identifying classes after inserting its elements (see watchForGooglePickerOverlay).
 * `!important` overrides any inline z-index Google sets.
 */
function raiseGooglePickerAbove(alertZIndex: number) {
  let style = document.getElementById(kGooglePickerZIndexStyleId)
  // The rule is shared by every CFM client on the page, so keep the highest level any has asked for.
  const backdropZIndex = Math.max(alertZIndex + 10, Number(style?.dataset.zIndex) || 0)
  // Google's own z-index already keeps the Picker in front.
  if (backdropZIndex <= kGooglePickerZIndex) return
  if (!style) {
    style = document.createElement('style')
    style.id = kGooglePickerZIndexStyleId
    document.head.appendChild(style)
  }
  style.dataset.zIndex = String(backdropZIndex)
  style.textContent =
    `body > .picker.picker-dialog-bg { z-index: ${backdropZIndex} !important; }\n` +
    `body > .picker.picker-dialog { z-index: ${backdropZIndex + 1} !important; }`
}

const GoogleFileDialogTabView = createReactClassFactory({
  displayName: 'GoogleFileDialogTabView',

  getInitialState() {
    return {
      filename: this.props.client.state.metadata?.name ?? tr("~MENUBAR.UNTITLED_DOCUMENT")
    }
  },

  save() {
    let { filename } = this.state

    filename = filename.trim()
    if (filename.length === 0) {
      return
    }

    const metadata = new CloudMetadata({
      name: filename,
      type: ICloudFileTypes.File,
      parent: null,
      overwritable: true,
      provider: this.props.provider,
      providerData: {
        id: null
      }
    })

    this.props.onConfirm(metadata)
  },

  cancel() {
    this.props.onCancel()
  },

  isOpen() { return this.props.dialog.action === "openFile" },

  isSave() { return !this.isOpen() },

  showPicker(mode: "file" | "folder") {
    const { provider } = this.props
    if (!provider.hasUsableToken()) {
      // ask the user to sign in, then open the picker
      return provider.authorized((authorized: boolean) => authorized && this.showPicker(mode),
                                 { forceAuthorization: true })
    }
    const { options, readableMimetypes } = provider
    const { apiKey, appId } = options
    const mimeTypes = mode === "file" ? readableMimetypes.join(",") : "nonsense-mimetype-to-filter-out-files/kajhdflkajfhaslkdjfhasdlfkjhsdfkljh"

    const myDriveView = new google.picker.DocsView(google.picker.ViewId.DOCS)
    const starredView = new google.picker.DocsView(google.picker.ViewId.DOCS)
    const sharedView = new google.picker.DocsView(google.picker.ViewId.DOCS)
    const drivesView = new google.picker.DocsView(google.picker.ViewId.DOCS)

    myDriveView.setMimeTypes(mimeTypes)
    starredView.setMimeTypes(mimeTypes)
    sharedView.setMimeTypes(mimeTypes)
    drivesView.setMimeTypes(mimeTypes)

    myDriveView.setMode(google.picker.DocsViewMode.LIST)
    starredView.setMode(google.picker.DocsViewMode.LIST)
    sharedView.setMode(google.picker.DocsViewMode.LIST)
    drivesView.setMode(google.picker.DocsViewMode.LIST)

    myDriveView.setIncludeFolders(true)
    starredView.setIncludeFolders(true)
    sharedView.setIncludeFolders(true)
    drivesView.setIncludeFolders(true)

    if (mode === "folder") {
      myDriveView.setSelectFolderEnabled(true)
      starredView.setSelectFolderEnabled(true)
      sharedView.setSelectFolderEnabled(true)
      drivesView.setSelectFolderEnabled(true)
    }

    myDriveView.setOwnedByMe(true)
    starredView.setStarred(true)
    drivesView.setEnableDrives(true)

    // setLabel is in an internal api, so it may go away
    myDriveView.setLabel?.(tr("~GOOGLE_DRIVE.MY_DRIVE"))
    sharedView.setLabel?.(tr("~GOOGLE_DRIVE.SHARED_WITH_ME"))
    drivesView.setLabel?.(tr("~GOOGLE_DRIVE.SHARED_DRIVES"))
    starredView.setLabel?.(`★ ${tr("~GOOGLE_DRIVE.STARRED")}`)

    this.picker = new google.picker.PickerBuilder()
      .setLocale(getDefaultLang())
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .setOAuthToken(provider.authToken.access_token)
      .setTitle(mode === "file" ? tr("~GOOGLE_DRIVE.SELECT_A_FILE") : tr("~GOOGLE_DRIVE.SELECT_A_FOLDER"))
      .addView(myDriveView)
      .addView(sharedView)
      .addView(drivesView)
      .addView(starredView)
      .setCallback(this.pickerCallback)
      .build()
    // Must start watching BEFORE setVisible so our MutationObserver can
    // mark picker elements before React Aria's observer sets `inert`.
    this.pickerOverlayObserver?.disconnect()
    this.pickerOverlayObserver = watchForGooglePickerOverlay()

    this.picker.setVisible(true)
  },

  cleanupPickerOverlayObserver() {
    this.pickerOverlayObserver?.disconnect()
    this.pickerOverlayObserver = null
  },

  pickerCallback(data: any) {
    const { readableExtensions } = this.props.client.appOptions

    if (data.action === google.picker.Action.PICKED) {
      const document = data[google.picker.Response.DOCUMENTS][0]
      const type = document[google.picker.Document.TYPE]
      const pickedName = document[google.picker.Document.NAME]
      let name = pickedName
      let fileId = document[google.picker.Document.ID]
      let parentId = document[google.picker.Document.PARENT_ID]

      if (type === "folder") {
        // saves allow folders to be selected so we set the parent to the folder selected and fileId to null to create a new file
        name = this.state.filename
        parentId = fileId
        fileId = null
      } else {
        // if there are extensions defined ensure the file ends with one of them
        if (readableExtensions?.length > 0) {
          const hasValidExtension = readableExtensions.map((ex: string) => ex.trim()).reduce((result: boolean, extension: string) => {
            // CODAP accepts an empty string as a valid extension which should match any file
            return result || pickedName.endsWith(`.${extension}`) || extension.length === 0
          }, false)
          if (!hasValidExtension) {
            this.props.client.alert(tr("~GOOGLE_DRIVE.SELECT_VALID_FILE"), tr("~GOOGLE_DRIVE.SELECT_A_FILE"))
            return
          }
        }

        if (this.isSave() && (this.state.filename !== tr("~MENUBAR.UNTITLED_DOCUMENT"))) {
          // change the picked filename on saves if the user has customized the name in the save dialog
          name = this.state.filename
        }
      }

      const parent = parentId ? new CloudMetadata({
        type: CloudMetadata.Folder,
        provider: this.props.provider,
        providerData: {
          id: parentId
        }
      }) : null

      const pickedMetadata = new CloudMetadata({
        name,
        type: ICloudFileTypes.File,
        parent,
        overwritable: true,
        provider: this.props.provider,
        providerData: {
          id: fileId
        }
      })

      if (this.isOpen()) {
        this.props.onConfirm(pickedMetadata)
      } else {
        const finishSave = () => this.props.onConfirm(pickedMetadata)

        if (fileId) {
          // user picked a file so confirm if they want to overwrite it
          const prompt = tr("~FILE_DIALOG.OVERWRITE_CONFIRM", {filename: pickedName})
          this.props.client.confirm(prompt, finishSave, undefined, 'google-drive-save-prompt')
        } else {
          finishSave()
        }
      }
    } else if (data.action === google.picker.Action.CANCEL) {
      // DON'T call cancel so we keep the outer dialog open
      // this.props.onCancel();
    }

    this.cleanupPickerOverlayObserver()
  },

  componentDidMount() {
    // listen for when we are visible to auto show the picker on open requests
    this.observer = new IntersectionObserver((entries) => {
      if (this.isOpen()) {
        if (entries.find(e => e.isIntersecting)) {
          this.showPicker("file")
        }
      }
    }, { root: this.ref.parentElement })
    this.observer.observe(this.ref)
  },

  componentWillUnmount() {
    this.picker?.setVisible(false)
    this.picker?.dispose()
    this.cleanupPickerOverlayObserver()
    this.observer.unobserve(this.ref)
  },

  filenameChanged() {
    this.setState({
      filename: this.filenameRef.value
    })
  },

  renderLogo() {
    return (div(withTestId({ className: 'google-drive-concord-logo' }, 'cfm-google-drive-auth-logo'), ''))
  },

  renderUserInfo() {
    const { user } = this.props
    if (user) {
      return (
        div(withTestId({ className: "provider-message" }, 'cfm-google-drive-auth-user'),
          div({}, span({ style: { marginRight: 5 } }, tr("~GOOGLE_DRIVE.USERNAME_LABEL")), strong({}, user.name)),
          // HOTFIX: remove this until we can figure out why it is requesting more scopes
          // div({ className: "provider-message-action", onClick: this.props.logout }, tr("~GOOGLE_DRIVE.SELECT_DIFFERENT_ACCOUNT"))
        )
      )
    }
  },

  renderOpen() {
    return (div(withTestId({
      className: 'dialogTab googleFileDialogTab openDialog',
      ref: ((elt: any) => { return this.ref = elt })
    }, 'cfm-google-drive-open-panel'),
      this.renderLogo(),
      (div({ className: 'main-buttons' },
        (button(withTestId({
          onClick: () => this.showPicker("file")
        }, 'cfm-google-drive-open-panel-reopen-button'), tr("~GOOGLE_DRIVE.REOPEN_DRIVE"))),
      )),
      this.renderUserInfo(),
      (div({ className: 'buttons' },
        (button({ onClick: this.cancel, className: 'cancel' }, tr("~FILE_DIALOG.CANCEL")))
      ))
    ))
  },

  renderSave() {
    const canSave = this.state.filename.trim().length > 0
    const saveClassName = canSave ? "" : "disabled"
    return (div(withTestId({
      className: 'dialogTab googleFileDialogTab saveDialog',
      ref: ((elt: any) => { return this.ref = elt })
    }, 'cfm-google-drive-save-panel'),
      (input(withTestId({
        type: 'text',
        ref: ((elt: any) => { return this.filenameRef = elt }),
        value: this.state.filename,
        placeholder: (tr("~FILE_DIALOG.FILENAME")),
        onChange: this.filenameChanged,
        onKeyDown: this.watchForEnter
      }, 'cfm-google-drive-save-panel-filename-input'))),
      this.renderLogo(),
      (div({ className: 'main-buttons' },
        (button(withTestId({
          onClick: this.save,
          className: saveClassName,
          disabled: !canSave
        }, 'cfm-google-drive-save-panel-quick-save-button'), tr("~GOOGLE_DRIVE.QUICK_SAVE"))),
        (button(withTestId({
          onClick: () => this.showPicker("folder"),
          className: saveClassName,
          disabled: !canSave
        }, 'cfm-google-drive-save-panel-pick-folder-button'), tr("~GOOGLE_DRIVE.PICK_FOLDER"))),
        (button(withTestId({
          onClick: () => this.showPicker("file"),
          className: saveClassName,
          disabled: !canSave
        }, 'cfm-google-drive-save-panel-pick-file-button'), tr("~GOOGLE_DRIVE.PICK_FILE"))),
      )),
      this.renderUserInfo(),
      (div({ className: 'buttons' },
        (button({ onClick: this.cancel, className: 'cancel' }, (tr("~FILE_DIALOG.CANCEL"))))
      ))
    ))
  },

  render() {
    return this.isOpen() ? this.renderOpen() : this.renderSave()
  }
})

const GoogleDriveAuthorizationDialog = createReactClassFactory({
  displayName: 'GoogleDriveAuthorizationDialog',

  getInitialState() {
    return { apiLoadState: this.props.provider.apiLoadState }
  },

  // See comments in AuthorizeMixin for detailed description of the issues here.
  // The short version is that we need to maintain synchronized instance variable
  // and state to track authorization status while avoiding calling setState on
  // unmounted components, which doesn't work and triggers a React warning.

  UNSAFE_componentWillMount() {
    const updateLoadState = () => {
      if (this._isMounted) {
        return this.setState({ apiLoadState: this.props.provider.apiLoadState })
      }
    }
    return this.props.provider.waitForAPILoad().then(updateLoadState, updateLoadState)
  },

  componentDidMount() {
    this._isMounted = true
    this.setState({ apiLoadState: this.props.provider.apiLoadState })
    setGoogleDriveAuthorizationDialogState = (newState: any) => {
      this.setState(newState)
    }
  },

  componentWillUnmount() {
    // setGoogleDriveAuthorizationDialogState = undefined
    return this._isMounted = false
  },

  authenticate() {
    // we rely on the fact that the prior call to authorized has set the callback
    // we need here
    return this.props.provider.authorize(this.props.provider.authCallback)
  },

  render() {
    const messageMap: Record<ELoadState, React.ReactChild> = {
      [ELoadState.notLoaded]: div(withTestId({}, 'cfm-google-drive-auth-connecting'), tr("~GOOGLE_DRIVE.CONNECTING_MESSAGE")),
      [ELoadState.loaded]: button(withTestId({
        className: 'google-login-button',
        autoFocus: true,
        onClick: this.authenticate
      }, 'cfm-google-drive-auth-login-button'),
        span({ className: 'google-g-logo', 'aria-hidden': true }),
        tr("~GOOGLE_DRIVE.LOGIN_BUTTON_LABEL")),
      [ELoadState.errored]: div(withTestId({}, 'cfm-google-drive-auth-error'), tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE")),
      [ELoadState.missingScopes]: div(withTestId({ className: 'google-drive-missing-scopes' }, 'cfm-google-drive-auth-missing-scopes'),
        div({}, tr("~GOOGLE_DRIVE.MISSING_SCOPES_MESSAGE")),
        div({}, button(withTestId({
          className: 'google-login-button',
          onClick: this.authenticate
        }, 'cfm-google-drive-auth-login-button'),
          span({ className: 'google-g-logo', 'aria-hidden': true }),
          tr("~GOOGLE_DRIVE.LOGIN_BUTTON_LABEL")))
      ),
    }
    const contents = messageMap[this.state.apiLoadState as ELoadState] || "An unknown error occurred!"
    return (div(withTestId({ className: 'google-drive-auth' }, 'cfm-google-drive-auth-panel'),
      (div(withTestId({ className: 'google-drive-concord-logo' }, 'cfm-google-drive-auth-logo'), '')),
      (div({ className: 'google-drive-footer' },
        contents
      ))
    ))
  }
})

declare global {
  // loaded dynamically in waitForGAPILoad
  var gapi: any
  // loaded dynamically in waitForGISLoad
  var google: any
}

class GoogleDriveProvider extends ProviderInterface {
  static Name = 'googleDrive'
  static hasValidOptions = (options: any) => (typeof options?.clientId === 'string') &&
    (typeof options?.apiKey === 'string')
  static IMMEDIATE = true
  static SHOW_POPUP = false
  // how long sign-in waits for the user's name before reporting success without it
  static USER_NAME_WAIT_MS = 3000
  // how long Google's API modules may take to load before Drive is reported unavailable
  static MODULE_LOAD_TIMEOUT_MS = 30000
  // treat a token this close to expiring as expired, so a request doesn't start with a token that expires mid-flight
  static TOKEN_EXPIRY_MARGIN_MS = 60000
  static gisLoadPromise: Promise<unknown> = null
  static gapiLoadPromise: Promise<unknown> = null
  static apiLoadPromise: Promise<unknown> = null
  _autoRenewTimeout: number
  apiKey: string
  authCallback: (authorized: boolean) => void
  authToken: any
  // when authToken expires, in Date.now() terms; null if Google didn't say
  authTokenExpiresAt: number | null = null
  tokenClient: any
  client: CloudFileManagerClient
  clientId: string
  appId: string
  apiLoadState: ELoadState
  mimeType: string
  options: CFMGoogleDriveProviderOptions
  readableMimetypes: string[]
  extension: string
  readableExtensions: string[]
  scopes: string
  user: any
  onAuthorizationChangeCallback: OnAuthorizationChangeCallback | undefined
  promptForConsent: boolean

  constructor(options: CFMGoogleDriveProviderOptions | undefined, client: CloudFileManagerClient) {
    super({
      name: GoogleDriveProvider.Name,
      displayName: options?.displayName || (tr('~PROVIDER.GOOGLE_DRIVE')),
      urlDisplayName: options?.urlDisplayName,
      capabilities: {
        save: true,
        resave: true,
        'export': true,
        load: true,
        list: true,
        remove: false,
        rename: true,
        close: true,
        setFolder: true
      }
    })
    this.options = options
    this.client = client
    this.authToken = null
    this.user = null
    this.apiKey = this.options.apiKey
    this.clientId = this.options.clientId
    this.appId = this.options.appId
    if (!this.apiKey) {
      throw new Error((tr("~GOOGLE_DRIVE.ERROR_MISSING_APIKEY")))
    }
    if (!this.clientId) {
      throw new Error((tr("~GOOGLE_DRIVE.ERROR_MISSING_CLIENTID")))
    }
    if (!this.appId) {
      throw new Error((tr("~GOOGLE_DRIVE.ERROR_MISSING_APPID")))
    }
    this.scopes = (this.options.scopes || [
      'https://www.googleapis.com/auth/drive.install',
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/userinfo.profile'
    ]).join(" ")
    this.mimeType = this.options.mimeType || "text/plain"
    this.readableMimetypes = this.options.readableMimetypes

    // The rule applies to any Picker opened later, so write it while the app's options are known.
    raiseGooglePickerAbove(resolveModalZIndex(client?.appOptions?.ui?.modalZIndex).alert)

    this.apiLoadState = ELoadState.notLoaded
    // Record the result in one step, so callers that wait for the load afterward see it.
    this.waitForAPILoad().then(
      () => this.apiLoadState = ELoadState.loaded,
      () => this.apiLoadState = ELoadState.errored
    )
  }

  /**
   * Invokes the provided callback with whether there is an authenticated user.
   * If authCallback is not defined, return the best result that can be had
   * synchronously.
   */
  authorized(authCallback: ((authorized: boolean) => void), options?: AuthorizedOptions) {
    if (!(authCallback == null)) { this.authCallback = authCallback }
    if (authCallback) {
      if (this.hasUsableToken()) {
        return authCallback(true)
      } else {
        if (options?.forceAuthorization) {
          // Signing in can't succeed, so say why rather than asking.
          if (this.apiLoadState === ELoadState.errored) {
            return this.showConnectionError()
          }
          return this.client.confirmDialog({
            className: 'login-to-google-confirm-dialog',
            title: tr('~PROVIDER.GOOGLE_DRIVE'),
            message: tr('~GOOGLE_DRIVE.SIGN_IN_MESSAGE'),
            yesTitle: tr('~GOOGLE_DRIVE.LOGIN_BUTTON_LABEL'),
            hideNoButton: true,
            confirmKind: 'google-login',
            callback: () => {
              return this.doAuthorize(GoogleDriveProvider.SHOW_POPUP)
            },
            // Dismissing the prompt declines to sign in. Report it after the prompt has closed,
            // because closing it would also clear any prompt the caller opens in response.
            rejectCallback: () => setTimeout(() => authCallback(false))
          })
        } else {
          return this.doAuthorize(GoogleDriveProvider.IMMEDIATE)
        }
      }
    } else {
      return this.hasUsableToken()
    }
  }

  // Google's access tokens expire (after about an hour) and can't be renewed without the user, so an
  // expired token counts as no token: callers then ask the user to sign in again.
  hasUsableToken() {
    if (!this.authToken) return false
    return this.authTokenExpiresAt == null ||
      Date.now() < this.authTokenExpiresAt - GoogleDriveProvider.TOKEN_EXPIRY_MARGIN_MS
  }

  doAuthorize(immediate: boolean) {
    // A failed load is reported to this call's caller (a later call may replace this.authCallback),
    // unless the user asked to sign in, who is shown the error instead.
    const callerAuthCallback = this.authCallback
    return this.waitForAPILoad().then(() => {

      this.tokenClient.callback = (tokenResponse: any) => {
        if (tokenResponse?.error) {
          this.reportNotSignedIn()
          return
        }

        const params = [tokenResponse, ...this.scopes.split(" ")]
        const hasGrantedAllScopes = google.accounts.oauth2.hasGrantedAllScopes.apply(null, params)
        if (hasGrantedAllScopes) {
          // Store the token right away, so the picker and loader can use it.
          this.authToken = tokenResponse
          const expiresInSec = Number(tokenResponse.expires_in)
          this.authTokenExpiresAt = expiresInSec > 0 ? Date.now() + expiresInSec * 1000 : null
          // Report to the caller waiting now, even if another caller is stored before the name arrives.
          const authCallback = this.authCallback
          let reported = false
          const reportSuccess = () => {
            if (reported) return
            reported = true
            clearTimeout(userNameTimer)
            if (typeof authCallback === 'function') {
              authCallback(true)
            }
          }
          // The user's name is only displayed, so sign-in waits briefly for it, then goes on without it.
          const userNameTimer = setTimeout(reportSuccess, GoogleDriveProvider.USER_NAME_WAIT_MS)
          Promise.resolve()
            .then(() => gapi.client.oauth2.userinfo.get())
            .then(({ result }: any) => { this.user = result }, () => { /* sign in without the name */ })
            .then(reportSuccess)
        } else {
          setGoogleDriveAuthorizationDialogState?.({ apiLoadState: ELoadState.missingScopes })
          this.reportNotSignedIn()
        }
      }

      if (!immediate) {
        this.tokenClient.requestAccessToken({ prompt: this.promptForConsent ? 'consent' : '' })
      } else if (typeof callerAuthCallback === 'function') {
        // Getting a token takes a popup, which needs a click. Report that the user isn't signed in,
        // so the caller can ask (e.g. saving prompts the user, then retries).
        callerAuthCallback(false)
      }
    }, () => {
      if (!immediate) {
        // the user asked to sign in, so say why it can't happen
        this.showConnectionError()
      } else if (typeof callerAuthCallback === 'function') {
        callerAuthCallback(false)
      }
    })
  }

  // Google Drive is unavailable for the rest of the page's life, so the caller isn't told to retry.
  private showConnectionError() {
    this.client.alert(tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE"), () => this.client.ready())
  }

  // Sign-in failed (e.g. the user denied access or closed the popup); the waiting caller decides what to show.
  private reportNotSignedIn() {
    if (typeof this.authCallback === 'function') {
      this.authCallback(false)
    }
  }

  authorize(callback: any) {
    this.authCallback = callback
    // Calling doAuthorize with immediate set to false permits an authorization
    // dialog, if necessary
    this.doAuthorize(!GoogleDriveProvider.IMMEDIATE)
  }

  renderAuthorizationDialog() {
    return (GoogleDriveAuthorizationDialog({ provider: this }))
  }

  renderUser() {
    if (this.user) {
      const providerName = providerTestIdName(GoogleDriveProvider.Name)
      return (span(withTestId({ className: 'gdrive-user' }, `cfm-menu-bar-user-${providerName}`), (span({ className: 'gdrive-icon' })), this.user.name))
    } else {
      return null
    }
  }

  renderFileDialogTabView(fileDialogTabViewProps: any) {
    return GoogleFileDialogTabView({ ...fileDialogTabViewProps, user: this.user, logout: this.logout.bind(this) })
  }

  save(content: any, metadata: CloudMetadata, callback: ProviderSaveCallback) {
    return this.waitForAPILoad().then(() => {
      return this.saveFile(content, metadata, callback)
    }, () => callback(tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE")))
  }

  load(metadata: CloudMetadata, callback: ProviderLoadCallback) {
    // ask the user to sign in, then load the file
    const signInThenLoad = () => this.authorized((authorized: boolean) => authorized
                                                    ? this.loadFile(metadata, callback)
                                                    : callback(tr("~GOOGLE_DRIVE.UNABLE_TO_LOAD")),
                                                  { forceAuthorization: true })
    return this.waitForAPILoad().then(() => {
      if (!this.hasUsableToken()) {
        return signInThenLoad()
      }
      // Google can reject a token before it expires (e.g. revoked, or the clock jumped back). Then sign in again, once.
      return this.loadFile(metadata, callback, (rejectedToken: any) => {
        if (this.authToken !== rejectedToken) {
          // A sign-in or another load replaced or cleared the token since this request was sent. Retry directly
          // when a token is usable, since authorized() would keep this load's callback for later sign-ins.
          return this.hasUsableToken() ? this.loadFile(metadata, callback) : signInThenLoad()
        }
        this.authToken = null
        this.authTokenExpiresAt = null
        signInThenLoad()
      })
    }, () => callback(tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE")))
  }

  can(capability: ECapabilities, metadata?: CloudMetadata) {
    // disable autosave for readonly files
    if (capability === ECapabilities.resave && metadata && !metadata.overwritable) {
      return false
    }
    return super.can(capability, metadata)
  }

  remove(metadata: CloudMetadata, callback?: ProviderRemoveCallback) {
    return this.waitForAPILoad().then(() => {
      const request = gapi.client.drive.files["delete"]({
        fileId: metadata.providerData.id
      })
      return request.execute((result: any) => callback?.(result?.error))
    }, () => callback?.(tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE")))
  }

  rename(metadata: CloudMetadata, newName: string, callback?: (err: string | null, metadata?: CloudMetadata) => void) {
    return this.waitForAPILoad().then(() => {
      const request = gapi.client.drive.files.update({
        fileId: metadata.providerData.id,
        resource: {
          name: CloudMetadata.withExtension(newName)
        }
      })
      return request.execute((result: any) => {
        if (result != null ? result.error : undefined) {
          return callback?.(result.error)
        } else {
          metadata.rename(newName)
          return callback?.(null, metadata)
        }
      })
    }, () => callback?.(tr("~GOOGLE_DRIVE.ERROR_CONNECTING_MESSAGE")))
  }

  close(metadata: CloudMetadata, callback: ProviderCloseCallback) { }
  // nothing to do now that the realtime library was removed

  canOpenSaved() { return true }

  openSaved(openSavedParams: any, callback: ProviderLoadCallback) {
    const parts = openSavedParams.split(OpenSavedParamDelimiter)
    const rawMetadata: any = {
      type: CloudMetadata.File,
      provider: this,
      providerData: {
        id: parts[0]
      }
    }
    if (parts.length > 1) {
      rawMetadata.providerData.driveId = parts[1]
    }
    const metadata = new CloudMetadata(rawMetadata)
    return this.load(metadata, (err: string | null, content: any) => callback(err, content, metadata))
  }

  getOpenSavedParams(metadata: CloudMetadata) {
    const parts = [metadata.providerData.id]
    if (metadata.providerData.driveId) {
      parts.push(metadata.providerData.driveId)
    }
    return parts.join(OpenSavedParamDelimiter)
  }

  fileDialogDisabled(folder: CloudMetadata) {
    // disable the open/save dialog until a folder or drive is selected
    if (!folder || (folder.providerData.driveType === EDriveType.sharedDrives) && !folder.providerData.driveId) {
      return true
    }
    return false
  }

  logout() {
    this.user = null
    this.authToken = null
    this.authTokenExpiresAt = null
    this.promptForConsent = true
    gapi.client.setToken(null)
    this.onAuthorizationChangeCallback?.(false)
  }

  onAuthorizationChange(callback: OnAuthorizationChangeCallback) {
    this.onAuthorizationChangeCallback = callback
  }

  isAuthorizationRequired() {
    return true
  }

  // Google's scripts can load without setting themselves up (e.g. in Facebook's in-app browser) or be blocked;
  // both reject the load promise.
  waitForAPILoad() {
    return GoogleDriveProvider.apiLoadPromise || (GoogleDriveProvider.apiLoadPromise = Promise.all([this.waitForGISLoad(), this.waitForGAPILoad()]))
  }

  private waitForGAPILoad() {
    return GoogleDriveProvider.gapiLoadPromise || (GoogleDriveProvider.gapiLoadPromise = new Promise<void>((resolve, reject) => {
      // run a script or loader callback, turning a throw into a rejection
      const guard = (fn: () => void) => () => {
        try { fn() } catch (e) { reject(e) }
      }
      const script = document.createElement('script')
      script.src = "https://apis.google.com/js/api.js"
      script.onload = guard(() => {
        if (typeof window.gapi?.load !== 'function') {
          throw new Error("Google API script loaded without gapi.load")
        }
        // gapi.load fetches each module separately, and reports a failed or slow fetch only to these handlers.
        const loadModule = (name: string, callback: () => void) => gapi.load(name, {
          callback: guard(callback),
          onerror: () => reject(new Error(`Google API module ${name} failed to load`)),
          timeout: GoogleDriveProvider.MODULE_LOAD_TIMEOUT_MS,
          ontimeout: () => reject(new Error(`Google API module ${name} timed out`))
        })
        loadModule("client", () => {
          loadModule('client:picker', () => {
            gapi.client.init({})
              .then(() => Promise.all([
                gapi.client.load("https://www.googleapis.com/discovery/v1/apis/drive/v3/rest"),
                gapi.client.load('https://www.googleapis.com/discovery/v1/apis/oauth2/v1/rest')
              ]))
              .then(() => resolve())
              .catch(reject)  // eslint-disable-line @typescript-eslint/dot-notation
          })
        })
      })
      script.onerror = () => reject(new Error("Google API script failed to load"))
      document.head.appendChild(script)
    }))
  }

  private waitForGISLoad() {
    return GoogleDriveProvider.gisLoadPromise || (GoogleDriveProvider.gisLoadPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = "https://accounts.google.com/gsi/client"
      script.onload = () => {
        try {
          if (typeof window.google?.accounts?.oauth2?.initTokenClient !== 'function') {
            throw new Error("Google sign-in script loaded without google.accounts.oauth2")
          }
          this.tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: this.clientId,
            scope: this.scopes,
            // Google reports a sign-in popup that was closed or blocked here, not through the token callback.
            error_callback: () => this.reportNotSignedIn()
          })
          resolve()
        } catch (e) {
          reject(e)
        }
      }
      script.onerror = () => reject(new Error("Google sign-in script failed to load"))
      document.head.appendChild(script)
    }))
  }

  // onUnauthorized, if given, handles Google rejecting the token, instead of reporting an error
  private loadFile(metadata: CloudMetadata, callback: ProviderLoadCallback,
                   onUnauthorized?: (rejectedToken: any) => void) {
    // a sign-in or another load may replace or clear this.authToken before this request finishes
    const token = this.authToken
    const fileId = metadata.providerData.shortcutDetails?.targetId || metadata.providerData.id
    const params: any = {
      fileId,
      fields: "id, mimeType, name, parents, capabilities(canEdit)",
      supportsAllDrives: true,
    }
    const driveId = metadata.providerData.driveId
    if (driveId) {
      params.driveId = driveId
    }
    const request = gapi.client.drive.files.get(params)
    return request.execute((file: any) => {
      if (file?.error?.code === 401 && onUnauthorized) {
        return onUnauthorized(token)
      }
      if (!file || file.error) {
        return callback(this.apiError(file, tr("~GOOGLE_DRIVE.UNABLE_TO_LOAD")))
      }
      metadata.rename(file.name)
      metadata.overwritable = file.capabilities?.canEdit ?? false
      metadata.providerData = { id: file.id }
      if (driveId) {
        metadata.providerData.driveId = driveId
      }
      metadata.mimeType = file.mimeType
      if ((metadata.parent == null) && file.parents?.length) {
        metadata.parent = new CloudMetadata({
          type: CloudMetadata.Folder,
          provider: this,
          providerData: {
            id: file.parents[0]
          }
        })
      }

      // v3 of the api removed the downloadUrl from the returned file data so we need to manually construct it
      const xhr = new XMLHttpRequest()
      xhr.open('GET', `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`)
      xhr.setRequestHeader("Authorization", `Bearer ${token.access_token}`)
      xhr.onload = () => {
        if (xhr.status === 401 && onUnauthorized) {
          return onUnauthorized(token)
        }
        switch (xhr.status) {
          case 200:
            callback(null, cloudContentFactory.createEnvelopedCloudContent(xhr.responseText))
            break
          case 403:
            callback("Sorry, you do not have access to the requested file")
            break
          default:
            callback(`Unable to download file content: Error ${xhr.status}`)
            break
        }
      }
      xhr.onerror = () => callback("Unable to download file content")
      return xhr.send()
    })
  }

  private saveFile(content: any, metadata: CloudMetadata, callback: ProviderSaveCallback) {
    const boundary = '-------314159265358979323846'
    const mimeType = metadata.mimeType || this.mimeType
    const headerContents: any = {
      name: metadata.filename,
      mimeType,
    }
    const fileId = metadata.providerData.shortcutDetails?.targetId || metadata.providerData.id
    const isUpdate = !!fileId
    const driveId = metadata.parent?.providerData.driveId

    if (!isUpdate) {
      const parentId = metadata.parent?.providerData.shortcutDetails?.targetId || metadata.parent?.providerData.id
      headerContents.parents = [parentId || "root"]
    }
    if (driveId) {
      headerContents.driveId = driveId
    }
    const header = JSON.stringify(headerContents)

    const [method, path] = Array.from(isUpdate ?
      ['PATCH', `/upload/drive/v3/files/${fileId}`]
      :
      ['POST', '/upload/drive/v3/files'])

    let transferEncoding = ""
    if (mimeType.indexOf("image/") === 0) {
      // assume we're transfering any images as base64
      transferEncoding = "\r\nContent-Transfer-Encoding: base64"
    }

    const body = [
      `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${header}`,
      `\r\n--${boundary}\r\nContent-Type: ${mimeType}${transferEncoding}\r\n\r\n${(typeof content.getContentAsJSON === 'function' ? content.getContentAsJSON() : undefined) || content}`,
      `\r\n--${boundary}--`
    ].join('')

    const request = gapi.client.request({
      path,
      method,
      params: { uploadType: 'multipart', supportsAllDrives: true },
      headers: {
        'Content-Type': `multipart/related; boundary="${boundary}"`,
        'Content-Length': body.length
      },
      body
    })

    return request.execute((file: any) => {
      if (callback) {
        if (file != null ? file.error : undefined) {
          return callback(tr("~GOOGLE_DRIVE.UNABLE_TO_UPLOAD_MSG", { message: file.error.message }), file.error.code)
        } else if (file) {
          metadata.providerData = { id: file.id }
          if (driveId) {
            metadata.providerData.driveId = driveId
          }
          return callback(null, file)
        } else {
          return callback(this.apiError(file, tr("~GOOGLE_DRIVE.UNABLE_TO_UPLOAD")))
        }
      }
    })
  }

  private apiError(result: any, prefix: string) {
    if (result?.message) {
      return `${prefix}: ${result.message}`
    } else {
      return prefix
    }
  }

  private topLevelDrives() {
    const drives = [
      new CloudMetadata({ name: tr("~GOOGLE_DRIVE.MY_DRIVE"), type: CloudMetadata.Folder, provider: this, providerData: { driveType: EDriveType.myDrive } }),
      new CloudMetadata({ name: tr("~GOOGLE_DRIVE.SHARED_WITH_ME"), type: CloudMetadata.Folder, provider: this, providerData: { driveType: EDriveType.sharedWithMe } }),
    ]
    if (!this.options.disableSharedDrives) {
      drives.push(new CloudMetadata({ name: tr("~GOOGLE_DRIVE.SHARED_DRIVES"), type: CloudMetadata.Folder, provider: this, providerData: { driveType: EDriveType.sharedDrives } }))
    }
    return drives
  }
}

export default GoogleDriveProvider
