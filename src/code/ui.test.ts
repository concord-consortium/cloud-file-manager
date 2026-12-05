import { CFMImportDialogSettings } from './app-options'
import { CloudFileManagerClient } from './client'
import { CloudFileManagerUI, CloudFileManagerUIEvent } from './ui'

describe('CloudFileManagerUI', () => {
  describe('importDataDialog', () => {
    const openImportDialog = async (importDialog?: CFMImportDialogSettings, settings?: CFMImportDialogSettings) => {
      const client = { appOptions: { ui: { importDialog } } } as unknown as CloudFileManagerClient
      const ui = new CloudFileManagerUI(client)
      const events: CloudFileManagerUIEvent[] = []
      ui.listen(event => events.push(event))
      ui.resolveIsInitialized(true)
      const callback = jest.fn()
      ui.importDataDialog(callback, settings)
      await ui.isInitialized
      return { events, callback }
    }

    it('sends the callback and the import settings in the showImportDialog event', async () => {
      const { events, callback } = await openImportDialog(undefined, { hideUrl: true })
      expect(events).toHaveLength(1)
      expect(events[0].type).toBe('showImportDialog')
      expect(events[0].data).toEqual({ callback, settings: { hideUrl: true } })
    })

    it.each([
      ['one import', undefined, { hideLocalFile: true, hideUrl: true }],
      ['the app-wide settings', { hideLocalFile: true, hideUrl: true }, undefined],
      ['one import and the app-wide settings together', { hideLocalFile: true }, { hideUrl: true }]
    ])('warns and opens no dialog when %s would hide both tabs', async (_label, importDialog, settings) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
      const { events } = await openImportDialog(importDialog, settings)
      expect(events).toHaveLength(0)
      expect(warn).toHaveBeenCalledTimes(1)
      warn.mockRestore()
    })

    it('opens the dialog when one import shows a tab the app hides', async () => {
      const { events } = await openImportDialog({ hideLocalFile: true, hideUrl: true }, { hideUrl: false })
      expect(events).toHaveLength(1)
    })
  })
})
