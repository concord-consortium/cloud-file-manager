import { CloudFileManagerClient } from './client'
import { CloudFileManagerUI, CloudFileManagerUIEvent } from './ui'

describe('CloudFileManagerUI', () => {
  describe('importDataDialog', () => {
    it('sends the callback and the import settings in the showImportDialog event', async () => {
      const ui = new CloudFileManagerUI({} as CloudFileManagerClient)
      const events: CloudFileManagerUIEvent[] = []
      ui.listen(event => events.push(event))
      ui.resolveIsInitialized(true)
      const callback = jest.fn()
      ui.importDataDialog(callback, { hideUrl: true })
      await ui.isInitialized
      expect(events).toHaveLength(1)
      expect(events[0].type).toBe('showImportDialog')
      expect(events[0].data).toEqual({ callback, settings: { hideUrl: true } })
    })
  })
})
