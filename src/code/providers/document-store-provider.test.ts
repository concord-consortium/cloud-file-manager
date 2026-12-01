import { CloudFileManagerClient } from '../client'
import DocumentStoreProvider from './document-store-provider'
import { CloudMetadata, ECapabilities } from './provider-interface'

jest.mock('@concord-consortium/lara-interactive-api')

const kNotice = 'The Concord Cloud has been shut down!\n\nPlease save your documents to another location.'

describe('DocumentStoreProvider deprecation notice', () => {
  it('shows its two translated sentences as text in the confirm after a document opens', () => {
    const client = new CloudFileManagerClient()
    const confirmDialog = jest.spyOn(client, 'confirmDialog').mockImplementation(() => undefined)
    const provider = new DocumentStoreProvider({ deprecationPhase: 3 }, client)
    provider.fileOpened({}, new CloudMetadata({ name: 'Doc', type: CloudMetadata.File }))
    expect(confirmDialog).toHaveBeenCalledTimes(1)
    expect(confirmDialog.mock.calls[0][0].message).toBe(kNotice)
  })

  it('shows the same text in the alert when its Save tab is selected', () => {
    const client = new CloudFileManagerClient()
    const alert = jest.spyOn(client, 'alert').mockImplementation(() => undefined)
    const provider = new DocumentStoreProvider({ deprecationPhase: 3 }, client)
    provider.onProviderTabSelected(ECapabilities.save)
    expect(alert).toHaveBeenCalledWith(kNotice, 'Concord Cloud Alert')
  })
})
