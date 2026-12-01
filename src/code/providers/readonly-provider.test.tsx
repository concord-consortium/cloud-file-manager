import React from 'react'
import { render, screen } from '@testing-library/react'
import $ from 'jquery'
import { CloudFileManagerClient } from '../client'
import ProviderTabbedDialog from '../views/provider-tabbed-dialog-view'
import { CloudMetadata } from './provider-interface'
import ReadOnlyProvider from './readonly-provider'

const kMarkup = '<img src=x onerror=alert(1)>'

interface ISentRequest {
  url: string
  dataTypes: string[]
}

// Records each request after jQuery's prefilters have run (so after any JSONP rewrite),
// then aborts it before a transport can load anything.
let sentRequests: ISentRequest[] = []
$.ajaxPrefilter((options: any, originalOptions: any, jqXHR: { abort: () => void }) => {
  sentRequests.push({ url: options.url, dataTypes: [...options.dataTypes] })
  jqXHR.abort()
})

const createProvider = (options: Record<string, unknown>) =>
  new ReadOnlyProvider(options as any, {} as CloudFileManagerClient)

const sentAsJson = (url: string) => [{ url, dataTypes: ['json'] }]

describe('ReadOnlyProvider', () => {
  beforeEach(() => {
    sentRequests = []
  })

  describe('never loads a link as a script', () => {
    const callbackLinks = [
      ['cross-origin =?', 'https://example.org/list.json?callback=?'],
      ['cross-origin ??', 'https://example.org/list.json??'],
      ['same-origin =?', '/list.json?callback=?']
    ]

    it.each(callbackLinks)('loads the src list (%s) as JSON', (_label, link) => {
      createProvider({ src: link }).list(null as any, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })

    it.each(callbackLinks)('loads a folder (%s) as JSON', (_label, link) => {
      createProvider({ json: [{ name: 'folder', type: 'folder', url: link }] }).list(null as any, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })

    it.each(callbackLinks)('loads a document (%s) as JSON', (_label, link) => {
      const metadata = new CloudMetadata({ name: 'doc', type: CloudMetadata.File, url: link })
      createProvider({ json: [] }).load(metadata, () => null)
      expect(sentRequests).toEqual(sentAsJson(link))
    })
  })

  it('shows markup in its label, names and descriptions as text in the Open dialog', async () => {
    const provider = createProvider({
      displayName: kMarkup,
      json: [
        { name: kMarkup, description: `Description ${kMarkup}`, content: '{}' },
        { name: `Folder ${kMarkup}`, type: 'folder', children: [] }
      ]
    })
    const client = { state: { availableProviders: [provider] }, alert: jest.fn(), confirm: jest.fn() }
    render(<ProviderTabbedDialog dialog={{ action: 'openFile', title: 'Open' }} close={jest.fn()} client={client as any} />)
    expect(screen.getByRole('tab', { name: kMarkup })).toBeInTheDocument()
    const documentItem = await screen.findByRole('option', { name: kMarkup })
    expect(documentItem).toHaveAttribute('title', `Description ${kMarkup}`)
    expect(screen.getByRole('option', { name: `Folder ${kMarkup}` })).toBeInTheDocument()
    expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
  })
})
