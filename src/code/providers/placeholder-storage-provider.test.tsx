import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { CloudFileManagerClient } from '../client'
import ProviderTabbedDialog from '../views/provider-tabbed-dialog-view'
import LocalFileProvider from './local-file-provider'
import { CloudMetadata, ECapabilities } from './provider-interface'
import PlaceholderStorageProvider from './placeholder-storage-provider'

jest.mock('@concord-consortium/lara-interactive-api')

const kLabel = 'Example Science Online'
const kMarkup = '<img src=x onerror=alert(1)>'
const message = (label: string) => `Files saved to ${label} would appear here. Saving isn't available in this demo.`

const createClient = (providers: any[]) => {
  const client = new CloudFileManagerClient()
  const alert = jest.spyOn(client, 'alert').mockImplementation(() => undefined)
  client.setAppOptions({ providers })
  return { client, alert }
}

const renderDialog = (action: string, providers: any[], close = jest.fn()) => {
  const client = { state: { availableProviders: providers }, alert: jest.fn(), confirm: jest.fn() }
  render(<ProviderTabbedDialog dialog={{ action, title: 'Title' }} close={close} client={client} />)
  return close
}

describe('PlaceholderStorageProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks()
    jest.requireMock('@concord-consortium/lara-interactive-api').getInitInteractiveMessage.mockReset()
  })

  it('is turned on by name, with its label, and no "Unknown provider" alert', () => {
    const { client, alert } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    expect(alert).not.toHaveBeenCalled()
    expect(client.state.availableProviders).toHaveLength(1)
    expect(client.state.availableProviders[0]).toBeInstanceOf(PlaceholderStorageProvider)
    expect(client.state.availableProviders[0].displayName).toBe(kLabel)
  })

  it('is left out of the default providers when an app names none', () => {
    const { getInitInteractiveMessage } = jest.requireMock('@concord-consortium/lara-interactive-api')
    getInitInteractiveMessage.mockImplementation(() => new Promise(() => undefined))
    const client = new CloudFileManagerClient()
    jest.spyOn(client, 'alert').mockImplementation(() => undefined)
    client.setAppOptions({})
    const names = client.state.availableProviders.map(provider => provider.name)
    expect(names).toContain('localFile')
    expect(names).not.toContain('placeholderStorage')
    expect(client.providers.placeholderStorage).toBeUndefined()
  })

  it('is labeled "Placeholder Storage" without a displayName', () => {
    const { client } = createClient(['placeholderStorage'])
    expect(client.state.availableProviders[0].displayName).toBe('Placeholder Storage')
  })

  it('is never chosen automatically and is never an autosave target', () => {
    const { client } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    const provider = client.state.availableProviders[0]
    for (const capability of Object.values(ECapabilities)) {
      expect(client.autoProvider(capability)).toBeUndefined()
    }
    client.state.metadata = new CloudMetadata({ name: 'doc', type: CloudMetadata.File, provider })
    client.state.dirty = true
    expect(client.shouldAutoSave()).toBeFalsy()
  })

  it('answers a #file= link with CFM\'s "no provider" message', () => {
    const windowAlert = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    const { client, alert } = createClient([{ name: 'placeholderStorage', displayName: kLabel }])
    client.openProviderFile('placeholderStorage', 'Mammals')
    expect(windowAlert).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledWith(
      'Could not open the specified document because an appropriate provider is not available.', expect.any(Function))
  })

  it('calls back with its message, and no browser alert, when a host saves, exports, loads or lists', () => {
    const windowAlert = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    const provider = new PlaceholderStorageProvider({ displayName: kLabel })
    const metadata = new CloudMetadata({ name: 'doc', type: CloudMetadata.File, provider })
    const calls = [
      (callback: jest.Mock) => provider.save('content', metadata, callback),
      (callback: jest.Mock) => provider.saveAsExport('content', metadata, callback),
      (callback: jest.Mock) => provider.load(metadata, callback),
      (callback: jest.Mock) => provider.list(metadata, callback)
    ]
    for (const call of calls) {
      const callback = jest.fn()
      call(callback)
      expect(callback).toHaveBeenCalledWith(message(kLabel))
    }
    expect(windowAlert).not.toHaveBeenCalled()
  })

  describe('its tab', () => {
    const provider = () => new PlaceholderStorageProvider({ displayName: kLabel })

    it.each(['openFile', 'saveFile', 'saveFileAs', 'createCopy', 'saveSecondaryFileAs'])(
      'shows the label and message, and only a Cancel button, in the %s dialog', action => {
        const close = renderDialog(action, [provider()])
        expect(screen.getByRole('tab', { name: kLabel })).toBeInTheDocument()
        const panel = screen.getByTestId('cfm-placeholder-storage-panel')
        expect(within(panel).getByTestId('cfm-placeholder-storage-message')).toHaveTextContent(message(kLabel))
        const buttons = within(panel).getAllByRole('button')
        expect(buttons).toHaveLength(1)
        expect(buttons[0]).toHaveTextContent('Cancel')
        expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument()
        fireEvent.click(buttons[0])
        expect(close).toHaveBeenCalled()
      })

    it('is not shown in the select-provider dialog', () => {
      renderDialog('selectProvider', [provider()])
      expect(screen.queryAllByRole('tab')).toHaveLength(0)
    })

    it('takes its place in the order of the providers option', () => {
      const localFile = new LocalFileProvider({}, {} as CloudFileManagerClient)
      renderDialog('openFile', [localFile, provider()])
      expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Local File', kLabel])
    })

    it('shows markup in its label as text', () => {
      const markupProvider = new PlaceholderStorageProvider({ displayName: kMarkup })
      renderDialog('openFile', [markupProvider])
      expect(screen.getByRole('tab', { name: kMarkup })).toBeInTheDocument()
      expect(screen.getByTestId('cfm-placeholder-storage-message')).toHaveTextContent(message(kMarkup))
      expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
    })
  })
})
