import React from "react"
import { CloudContent } from "./providers/provider-interface"

export interface CFMMenuItemObject {
  name?: string
  key?: string
  testId?: string
  action?: string | (() => void)
  items?: CFMMenuItem[]
  enabled?: boolean | (() => boolean)
  separator?: boolean
  icon?: string
}

export type CFMMenuItem = string | CFMMenuItemObject

export type CFMMenu = CFMMenuItem[]

export interface CFMMenuBarOptions {
  info?: string
  onInfoClick?: () => void
  subMenuExpandIcon?: string
  otherMenus?: CFMUIMenuOptions[]
  languageAnchorIcon?: string
  languageMenu?: {
    currentLang: string
    options: { label: string, langCode: string }[]
    onLangChanged?: (langCode: string) => void
  }
}

export interface CFMShareDialogSettings {
  serverUrl?: string
  serverUrlLabel?: string
}

// Set these for every import with `ui.importDialog`, or for one import as the second argument of
// `client.importDataDialog`; each one set for an import overrides the app-wide value. If the
// settings would hide both tabs, the dialog doesn't open and a warning is logged.
export interface CFMImportDialogSettings {
  // leaves out the local-file tab; explicit rather than inferred from providers lacking localFile,
  // which would drop the tab for apps that already list providers without it
  hideLocalFile?: boolean
  // leaves out the URL tab
  hideUrl?: boolean
}

export const resolveImportDialogSettings = (
  appSettings?: CFMImportDialogSettings, importSettings?: CFMImportDialogSettings
): CFMImportDialogSettings => ({
  hideLocalFile: importSettings?.hideLocalFile ?? appSettings?.hideLocalFile,
  hideUrl: importSettings?.hideUrl ?? appSettings?.hideUrl
})

// Stacking levels (CSS z-index) for CFM's modal dialogs. Set them above the app's own dialogs
// so that CFM's dialogs aren't hidden behind them while the rest of the page is inert.
export interface CFMModalZIndexOptions {
  // ordinary dialogs, such as open, save, share and import (default 10)
  dialog?: number
  // alerts, confirmations and the blocking modal (default 500); always kept above `dialog`.
  // The Google Drive provider also raises Google's file picker above this level.
  alert?: number
}

export interface CFMUIMenuOptions {
  className?: string
  // null => no menu; undefined => default menu
  menu?: CFMMenu | null
  menuAnchorIcon?: string
  menuAnchorName?: string
  // map from menu item string to menu display name for string-only menu items
  menuNames?: Record<string, string>
}

export interface CFMUIOptions extends CFMUIMenuOptions {
  menuBar?: CFMMenuBarOptions
  // used for setting the page title from the document name (see appSetsWindowTitle)
  windowTitleSuffix?: string
  windowTitleSeparator?: string
  newFileOpensInNewTab?: boolean
  newFileAddsNewToQuery?: boolean
  // if true, adds `beforeunload` handler to request confirmation before leaving page
  confirmCloseIfDirty?: boolean
  shareDialog?: CFMShareDialogSettings
  importDialog?: CFMImportDialogSettings
  modalZIndex?: CFMModalZIndexOptions
  clientToolBarPosition?: "top" | "left"
}

export interface CFMBaseProviderOptions {
  name?: string
  displayName?: string
  urlDisplayName?: string
  mimeType?: string
  // note different capitalization from CFMAppOptions
  readableMimetypes?: string[]
}

export interface CFMReadOnlyProviderOptions extends CFMBaseProviderOptions {
  src: string
  alphabetize: boolean
  json: any
  jsonCallback: (callback: (err: string | null, json: any) => void) => void
}

export interface CFMPatchProviderOptions extends CFMBaseProviderOptions {
  patch?: boolean
  patchObjectHash?: (obj: any) => string
}

export interface CFMLaraProviderLogData {
  operation: string
  documentID?: string
  documentUrl?: string
  runStateUrl?: string
  run_remote_endpoint?: string
  collaboratorUrls?: string[]
}

export interface CFMLaraProviderOptions extends CFMPatchProviderOptions {
  logLaraData?: (laraData: CFMLaraProviderLogData) => void
}

export interface CFMDocumentStoreProviderOptions extends CFMPatchProviderOptions {
  deprecationPhase: number
}

export interface CFMGoogleDriveProviderOptions extends CFMBaseProviderOptions {
  clientId: string
  apiKey: string
  appId: string
  scopes?: string[]
  disableSharedDrives?: boolean
}

/**
 * @deprecated The legacy Google Drive provider has been removed. Use `CFMGoogleDriveProviderOptions`,
 * which also requires `appId`. This alias will be removed in a future release.
 */
export type CFMLegacyGoogleDriveProviderOptions = Omit<CFMGoogleDriveProviderOptions, "appId">

export interface CFMCustomClientProviderOptions extends CFMBaseProviderOptions {
  createProvider: (providerBase: any) => any
}

export const isCustomClientProvider = (options: CFMProviderOptions): options is CFMCustomClientProviderOptions =>
              (options as any).createProvider != null

export type CFMProviderOptions = CFMBaseProviderOptions | CFMReadOnlyProviderOptions | CFMLaraProviderOptions |
                                CFMDocumentStoreProviderOptions | CFMGoogleDriveProviderOptions |
                                CFMCustomClientProviderOptions

export type ContentLoadFilterFn = (clientContent: CloudContent) => any
export type ContentSaveFilterFn = (clientContent: CloudContent) => any

export interface CFMSecondaryLogo {
  url: string
  // announced by screen readers; an empty string makes the image decorative
  alt: string
}

export interface CFMHashParams {
  sharedContentId?: string
  fileParams?: string
  copyParams?: string
  newInFolderParams?: string
}

export interface CFMAppOptions {
  // seconds (or milliseconds if > 1000), auto-save disabled by default
  autoSaveInterval?: number
  appName?: string
  appVersion?: string
  appIcon?: string
  // URL to an SVG image displayed as a focus ring around the app logo button.
  // When not provided, a standard CSS focus outline is used instead.
  appFocusRingIcon?: string
  // a second logo shown in the menu bar after the app's About button, outside it, since the
  // button's aria-label would hide its alt text; not focusable and hidden if it fails to load
  secondaryLogo?: CFMSecondaryLogo
  appBuildNum?: string
  // If appOrMenuElemId is set and usingIframe is true, then the CFM presents
  // its UI and the wrapped client app within the specified element.
  // If appOrMenuElemId is set and usingIframe is false, then the CFM presents its menubar
  // UI within the specified element, but there is no iframe or wrapped client app.
  appOrMenuElemId?: string
  // true if the menu bar should be hidden, false (default) otherwise
  hideMenuBar?: boolean
  ui?: CFMUIOptions
  // true if the application sets the page title
  // false (default) if CFM sets page title from document name
  appSetsWindowTitle?: boolean
  wrapFileContent?: boolean
  isClientContent?: (content: unknown) => boolean
  mimeType?: string
  // if present, used when saving to local file system
  // if set to "application/octet-stream " this prevents iOS from appending a file extension
  // based on MIME type
  localFileMimeType?: string
  // note different capitalization from CFMBaseProviderOptions
  readableMimeTypes?: string[]
  extension?: string
  readableExtensions?: string[]
  enableLaraSharing?: boolean
  log?: (event: string, eventData: any) => void
  providers?: (CFMProviderOptions | string)[]
  hashParams?: CFMHashParams
  sendPostMessageClientEvents?: boolean
  // if true, client app is wrapped in an iframe within the CFM-managed div
  usingIframe?: boolean
  // required when iframing - relative path to the app to wrap
  app?: string
  // called to preprocess content when loading files
  contentLoadFilter?: ContentLoadFilterFn
  // called to preprocess content when saving files
  contentSaveFilter?: ContentSaveFilterFn
  // allow clients to customize rendering, e.g. for React 18
  renderRoot?: (content: React.ReactNode, container: HTMLElement) => void
  // when usingIframe, specifies the `allow` property of the iframe (permissions policy)
  iframeAllow?: string
  // if false, language changes do not trigger a save first
  // default (undefined or true) preserves legacy behavior, appropriate for apps that reload on language change
  saveOnLanguageChange?: boolean
}
