import React, { useRef, useEffect } from 'react'
import ModalDialogView from './modal-dialog-view'
import tr from '../utils/translate'
import DialogMessageView from './dialog-message-view'
import { useModalZIndex } from './modal-z-index'

interface AlertDialogViewProps {
  title?: string
  message: unknown
  callback?: () => void
  close?: () => void
}

const AlertDialogView: React.FC<AlertDialogViewProps> = ({ title, message, callback, close }) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const { alert: alertZIndex } = useModalZIndex()

  useEffect(() => {
    closeButtonRef.current?.focus()
  }, [])

  const handleClose = () => {
    close?.()
    callback?.()
  }

  return (
    <ModalDialogView title={title || tr('~ALERT_DIALOG.TITLE')} close={handleClose} zIndex={alertZIndex}>
      <div className="alert-dialog" data-testid="cfm-dialog-alert">
        <DialogMessageView
          className="alert-dialog-message"
          testId="cfm-dialog-alert-message"
          message={message}
        />
        <div className="buttons">
          <button
            ref={closeButtonRef}
            data-testid="cfm-dialog-alert-close-button"
            onClick={handleClose}
          >
            {tr('~ALERT_DIALOG.CLOSE')}
          </button>
        </div>
      </div>
    </ModalDialogView>
  )
}

export default AlertDialogView
