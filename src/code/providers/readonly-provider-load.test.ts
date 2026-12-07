import $ from 'jquery'
import { CloudFileManagerClient } from '../client'
import tr from '../utils/translate'
import { CloudMetadata } from './provider-interface'
import ReadOnlyProvider from './readonly-provider'

// What the fake transport answers with: an HTTP status and body, or no response at all.
type FakeResponse = { status: number, body: string } | { networkFailure: true }
let fakeResponse: FakeResponse

// Answers every JSON request synchronously; jQuery still applies its own status
// handling and text-to-JSON conversion, so parse errors arise as they would in a browser.
$.ajaxTransport('json', () => ({
  send(_headers, complete) {
    if ('networkFailure' in fakeResponse) {
      complete(0, 'error')
    } else {
      complete(fakeResponse.status, fakeResponse.status === 200 ? 'success' : 'error', { text: fakeResponse.body })
    }
  },
  abort() { /* the response is already delivered */ }
}))

const kName = 'Example Document'

const load = () => {
  const callback = jest.fn()
  const provider = new ReadOnlyProvider({ json: [] } as any, {} as CloudFileManagerClient)
  provider.load(new CloudMetadata({ name: kName, type: CloudMetadata.File, url: 'https://example.org/doc.json' }), callback)
  expect(callback).toHaveBeenCalledTimes(1)
  return callback.mock.calls[0]
}

describe('ReadOnlyProvider load from a url', () => {
  let consoleError: jest.SpyInstance

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => null)
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('loads a JSON document', () => {
    fakeResponse = { status: 200, body: '{"name":"doc","content":{"a":1}}' }
    const [err, content] = load()
    expect(err).toBeNull()
    expect(content.getContent()).toEqual(expect.objectContaining({ name: 'doc', content: { a: 1 } }))
  })

  it('reports a missing file', () => {
    fakeResponse = { status: 404, body: 'Not Found' }
    expect(load()).toEqual([tr('~READ_ONLY.LOAD_404_ERROR', { filename: kName })])
  })

  it('reports another HTTP error with its status', () => {
    fakeResponse = { status: 503, body: 'Unavailable' }
    const [err] = load()
    expect(err).toBe(tr('~READ_ONLY.LOAD_HTTP_ERROR', { filename: kName, status: '503' }))
    expect(err).toContain('503')
  })

  it('reports a web page as not a document', () => {
    fakeResponse = { status: 200, body: '<!DOCTYPE html><html><body>CODAP</body></html>' }
    expect(load()).toEqual([tr('~READ_ONLY.LOAD_PARSE_ERROR', { filename: kName })])
  })

  it('reports a network failure', () => {
    fakeResponse = { networkFailure: true }
    expect(load()).toEqual([tr('~READ_ONLY.LOAD_NETWORK_ERROR', { filename: kName })])
  })

  it('gives each failure its own message naming the file', () => {
    const messages = [
      tr('~READ_ONLY.LOAD_404_ERROR', { filename: kName }),
      tr('~READ_ONLY.LOAD_HTTP_ERROR', { filename: kName, status: '503' }),
      tr('~READ_ONLY.LOAD_PARSE_ERROR', { filename: kName }),
      tr('~READ_ONLY.LOAD_NETWORK_ERROR', { filename: kName })
    ]
    expect(new Set(messages).size).toBe(messages.length)
    messages.forEach(message => {
      expect(message).toContain(`'${kName}'`)
      expect(message).not.toContain('~READ_ONLY')
    })
  })
})

describe('ReadOnlyProvider load by name', () => {
  it('reports a name that matches no file as not found', async () => {
    const callback = jest.fn()
    const provider = new ReadOnlyProvider({ json: [{ name: 'Other', content: '{}' }] } as any, {} as CloudFileManagerClient)
    provider.load(new CloudMetadata({ name: kName, type: CloudMetadata.File }), callback)
    await new Promise(resolve => setTimeout(resolve))
    expect(callback.mock.calls).toEqual([[tr('~READ_ONLY.LOAD_404_ERROR', { filename: kName })]])
  })
})
