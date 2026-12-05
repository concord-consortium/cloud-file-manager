import { act, render, screen } from '@testing-library/react'
import React from 'react'
import AlertDialogView from './alert-dialog-view'
import AppView from './app-view'
import BlockingModalView from './blocking-modal-view'
import ConfirmDialogView from './confirm-dialog-view'
import ModalDialogView from './modal-dialog-view'
import { ModalZIndexProvider, resolveModalZIndex } from './modal-z-index'
import { CFMModalZIndexOptions } from '../app-options'

// The overlay carries the z-index; the modal content sits one above it.
const overlayZIndex = (testId: string) => {
  const overlay = screen.getByTestId(testId).closest('.modal') as HTMLElement
  return overlay.style.zIndex
}
const contentZIndex = (testId: string) => {
  const content = screen.getByTestId(testId).closest('.modal-content') as HTMLElement
  return content.style.zIndex
}

const renderWith = (zIndex: CFMModalZIndexOptions | undefined, element: React.ReactElement) =>
  render(<ModalZIndexProvider options={zIndex}>{element}</ModalZIndexProvider>)

describe('resolveModalZIndex', () => {
  it('defaults to 10 for dialogs and 500 for alerts', () => {
    expect(resolveModalZIndex()).toEqual({ dialog: 10, alert: 500 })
    expect(resolveModalZIndex({})).toEqual({ dialog: 10, alert: 500 })
  })

  it('uses the values the app sets', () => {
    expect(resolveModalZIndex({ dialog: 2000, alert: 3000 })).toEqual({ dialog: 2000, alert: 3000 })
  })

  it('keeps alerts above dialogs when the app sets them at or below dialogs', () => {
    expect(resolveModalZIndex({ dialog: 2000 })).toEqual({ dialog: 2000, alert: 2001 })
    expect(resolveModalZIndex({ dialog: 2000, alert: 2000 })).toEqual({ dialog: 2000, alert: 2001 })
    expect(resolveModalZIndex({ dialog: 2000, alert: 1000 })).toEqual({ dialog: 2000, alert: 2001 })
  })

  it('uses an alert value just above dialogs as the app sets it', () => {
    expect(resolveModalZIndex({ dialog: 2000, alert: 2001 })).toEqual({ dialog: 2000, alert: 2001 })
    expect(resolveModalZIndex({ dialog: 2000, alert: 2002 })).toEqual({ dialog: 2000, alert: 2002 })
  })

  it('also keeps alerts above dialogs when only the alert is lowered', () => {
    expect(resolveModalZIndex({ alert: 5 })).toEqual({ dialog: 10, alert: 11 })
  })
})

describe('modal z-index', () => {
  describe('without the option', () => {
    it('leaves ordinary dialogs at 10', () => {
      render(<ModalDialogView title="Dialog" />)
      expect(overlayZIndex('cfm-dialog-title')).toBe('10')
      expect(contentZIndex('cfm-dialog-title')).toBe('11')
    })

    it('leaves alerts, confirms and the blocking modal at 500', () => {
      const { unmount } = render(<AlertDialogView message="Alert" />)
      expect(overlayZIndex('cfm-dialog-alert')).toBe('500')
      expect(contentZIndex('cfm-dialog-alert')).toBe('501')
      unmount()

      const { unmount: unmountConfirm } = render(<ConfirmDialogView message="Confirm" />)
      expect(overlayZIndex('cfm-dialog-confirm-yes-button')).toBe('500')
      unmountConfirm()

      render(<BlockingModalView message="Blocking" />)
      expect(overlayZIndex('cfm-blocking-modal')).toBe('500')
    })

    it('leaves the defaults unchanged when the provider has no options', () => {
      renderWith(undefined, <ModalDialogView title="Dialog" />)
      expect(overlayZIndex('cfm-dialog-title')).toBe('10')
    })
  })

  describe('with the option set', () => {
    const zIndex = { dialog: 2000, alert: 3000 }

    it('applies the dialog value to ordinary dialogs', () => {
      renderWith(zIndex, <ModalDialogView title="Dialog" />)
      expect(overlayZIndex('cfm-dialog-title')).toBe('2000')
      expect(contentZIndex('cfm-dialog-title')).toBe('2001')
    })

    it('applies the alert value to alerts', () => {
      renderWith(zIndex, <AlertDialogView message="Alert" />)
      expect(overlayZIndex('cfm-dialog-alert')).toBe('3000')
      expect(contentZIndex('cfm-dialog-alert')).toBe('3001')
    })

    it('applies the alert value to confirms', () => {
      renderWith(zIndex, <ConfirmDialogView message="Confirm" />)
      expect(overlayZIndex('cfm-dialog-confirm-yes-button')).toBe('3000')
    })

    it('applies the alert value to the blocking modal', () => {
      renderWith(zIndex, <BlockingModalView message="Blocking" />)
      expect(overlayZIndex('cfm-blocking-modal')).toBe('3000')
    })

    it('applies a zero dialog value rather than falling back to the stylesheet', () => {
      const { unmount } = renderWith({ dialog: 0, alert: 0 }, <ModalDialogView title="Dialog" />)
      expect(overlayZIndex('cfm-dialog-title')).toBe('0')
      expect(contentZIndex('cfm-dialog-title')).toBe('1')
      unmount()

      renderWith({ dialog: 0, alert: 0 }, <AlertDialogView message="Alert" />)
      expect(overlayZIndex('cfm-dialog-alert')).toBe('1')
    })

    it('lets an explicit zIndex prop override the dialog value', () => {
      renderWith(zIndex, <ModalDialogView title="Dialog" zIndex={42} />)
      expect(overlayZIndex('cfm-dialog-title')).toBe('42')
    })
  })
})

// The menu bar isn't under test here, so leave it out of the AppView renders.
jest.mock('./menu-bar-view', () => () => null)

describe('AppView', () => {
  // A minimal client that lets the test send the UI events that open dialogs.
  const renderAppView = (modalZIndex?: CFMModalZIndexOptions) => {
    let sendUIEvent: (event: any) => void = () => undefined
    const client = {
      state: {},
      listen: jest.fn(),
      _ui: {
        menu: { items: [] as any[] },
        listen: (listener: (event: any) => void) => { sendUIEvent = listener },
        resolveIsInitialized: jest.fn()
      }
    }
    render(<AppView client={client as any} appOrMenuElemId="menu" hideMenuBar ui={{ modalZIndex }} />)
    return (type: string, data: any) => act(() => sendUIEvent({ type, data }))
  }

  it("passes the app's modalZIndex option to its dialogs and alerts", () => {
    const sendUIEvent = renderAppView({ dialog: 2000, alert: 3000 })
    sendUIEvent('showRenameDialog', { filename: 'doc', callback: jest.fn() })
    sendUIEvent('showAlertDialog', { message: 'Alert' })
    expect(overlayZIndex('cfm-dialog-rename')).toBe('2000')
    expect(overlayZIndex('cfm-dialog-alert')).toBe('3000')
  })

  it('keeps the defaults when the app sets no option', () => {
    const sendUIEvent = renderAppView()
    sendUIEvent('showRenameDialog', { filename: 'doc', callback: jest.fn() })
    sendUIEvent('showAlertDialog', { message: 'Alert' })
    expect(overlayZIndex('cfm-dialog-rename')).toBe('10')
    expect(overlayZIndex('cfm-dialog-alert')).toBe('500')
  })
})
