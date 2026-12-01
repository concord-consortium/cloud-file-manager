import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { CFMImportDialogSettings } from '../app-options'
import ImportTabbedDialog from './import-tabbed-dialog-view'

const renderImportDialog = (importDialog?: CFMImportDialogSettings) => {
  const client = { alert: jest.fn(), appOptions: { ui: { importDialog } } }
  const callback = jest.fn()
  const close = jest.fn()
  render(<ImportTabbedDialog dialog={{ callback }} close={close} client={client} />)
  return { callback, close }
}

describe('ImportTabbedDialog', () => {
  it.each([
    ['without the option', undefined],
    ['with hideLocalFile false', { hideLocalFile: false }]
  ])('has the local-file tab first and the URL tab %s', (_label, importDialog) => {
    renderImportDialog(importDialog)
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Local File', 'URL'])
    expect(screen.getByRole('tab', { name: 'Local File' })).toHaveAttribute('aria-selected', 'true')
  })

  it('has only the URL tab, selected, with hideLocalFile', () => {
    renderImportDialog({ hideLocalFile: true })
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['URL'])
    expect(screen.getByRole('tab', { name: 'URL' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('cfm-local-file-load-panel')).not.toBeInTheDocument()
  })

  it('imports a url from the URL tab with hideLocalFile', () => {
    const { callback, close } = renderImportDialog({ hideLocalFile: true })
    fireEvent.change(screen.getByTestId('cfm-dialog-import-tab-url-input'), { target: { value: 'https://example.com/data.csv' } })
    fireEvent.click(screen.getByTestId('cfm-dialog-import-tab-url-import-button'))
    expect(callback).toHaveBeenCalledWith({ url: 'https://example.com/data.csv', via: 'select' })
    expect(close).toHaveBeenCalled()
  })
})
