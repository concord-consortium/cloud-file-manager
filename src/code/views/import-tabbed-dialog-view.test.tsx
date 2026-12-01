import React from 'react'
import { render, screen } from '@testing-library/react'
import { CFMImportDialogSettings } from '../app-options'
import ImportTabbedDialog from './import-tabbed-dialog-view'

const renderImportDialog = (importDialog?: CFMImportDialogSettings) => {
  const client = { alert: jest.fn(), appOptions: { ui: { importDialog } } }
  render(<ImportTabbedDialog dialog={{ callback: jest.fn() }} close={jest.fn()} client={client} />)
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
})
