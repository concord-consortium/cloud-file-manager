import React from 'react'
import $ from 'jquery'
import { render, screen } from '@testing-library/react'
import { CloudFileManagerClient } from '../client'
import tr from '../utils/translate'
import AlertDialogView from './alert-dialog-view'
import ConfirmDialogView from './confirm-dialog-view'

jest.mock('@concord-consortium/lara-interactive-api')

const kMarkup = '<img src=x onerror=alert(1)>'

// Runs a client action whose document fails to load, then renders the alert it raised.
const renderAlertFrom = async (providers: any[], action: (client: CloudFileManagerClient) => void) => {
  const ajax = jest.spyOn($, 'ajax').mockImplementation((options: any) => options.error({ status: 404 }, 'error', 'Not Found'))
  const client = new CloudFileManagerClient()
  client.setAppOptions({ providers })
  const alertDialog = jest.spyOn((client as any)._ui, 'alertDialog').mockImplementation(() => undefined)
  action(client)
  await new Promise(resolve => setTimeout(resolve))
  ajax.mockRestore()
  expect(alertDialog).toHaveBeenCalledTimes(1)
  const [message] = alertDialog.mock.calls[0] as [string]
  render(<AlertDialogView message={message} />)
  return screen.getByTestId('cfm-dialog-alert-message')
}

describe('dialog messages that quote a document name or link', () => {
  it("shows a read-only document's name as text when it fails to load", async () => {
    const providers = [{
      name: 'readOnly', urlDisplayName: 'examples',
      json: [{ name: kMarkup, url: 'https://example.org/missing.json' }]
    }]
    const messageDiv = await renderAlertFrom(providers, client => client.openProviderFile('examples', kMarkup))
    expect(messageDiv.textContent).toBe(`Unable to load '${kMarkup}'.The file was not found.`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  it('shows a link as text when the URL provider fails to load it', async () => {
    const link = `https://example.org/${kMarkup}`
    const messageDiv = await renderAlertFrom([], client => client.openUrlFile(link))
    expect(messageDiv.textContent).toBe(`Unable to load document from '${link}'`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })

  it('shows a name substituted into the translated overwrite question as text', () => {
    render(<ConfirmDialogView message={tr('~FILE_DIALOG.OVERWRITE_CONFIRM', { filename: kMarkup })} />)
    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent)
      .toBe(`Are you sure you want to overwrite ${kMarkup}?`)
    expect(document.querySelectorAll('img')).toHaveLength(0)
  })
})
