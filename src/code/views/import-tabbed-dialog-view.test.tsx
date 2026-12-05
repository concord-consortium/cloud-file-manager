import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { CFMImportDialogSettings } from '../app-options'
import ImportTabbedDialog from './import-tabbed-dialog-view'

const renderImportDialog = (importDialog?: CFMImportDialogSettings, settings?: CFMImportDialogSettings) => {
  const client = { alert: jest.fn(), appOptions: { ui: { importDialog } } }
  const callback = jest.fn()
  const close = jest.fn()
  render(<ImportTabbedDialog dialog={{ callback, settings }} close={close} client={client} />)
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

  const tabLabels = () => screen.getAllByRole('tab').map(tab => tab.textContent)

  it('has only the local-file tab, selected, with hideUrl for one import', () => {
    renderImportDialog(undefined, { hideUrl: true })
    expect(tabLabels()).toEqual(['Local File'])
    expect(screen.getByRole('tab', { name: 'Local File' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('cfm-dialog-import-tab-url-input')).not.toBeInTheDocument()
  })

  it('has only the local-file tab with the app-wide hideUrl', () => {
    renderImportDialog({ hideUrl: true })
    expect(tabLabels()).toEqual(['Local File'])
  })

  it('lets one import override the app-wide settings', () => {
    renderImportDialog({ hideUrl: true }, { hideUrl: false })
    expect(tabLabels()).toEqual(['Local File', 'URL'])
  })

  it('keeps the app-wide settings that one import leaves unset', () => {
    renderImportDialog({ hideLocalFile: true }, {})
    expect(tabLabels()).toEqual(['URL'])
  })

  it('shows both tabs and warns when the settings would hide both', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    renderImportDialog({ hideLocalFile: true }, { hideUrl: true })
    expect(tabLabels()).toEqual(['Local File', 'URL'])
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
