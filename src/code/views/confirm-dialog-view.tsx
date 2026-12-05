import React, { useRef, useEffect } from 'react'
import classNames from 'classnames'
import ModalDialogView from './modal-dialog-view'
import tr from '../utils/translate'
import DialogMessageView from './dialog-message-view'
import { useModalZIndex } from './modal-z-index'
import { sanitizeMenuItemKey } from '../utils/testids'

interface ConfirmDialogViewProps {
  title?: string
  message: unknown
  /** For CSS styling only. Use `confirmKind` for test selection — see specs/CFM-15-add-missing-data-test-id-values.md. */
  className?: string
  yesTitle?: string
  noTitle?: string
  hideNoButton?: boolean
  confirmKind?: string
  callback?: () => void
  rejectCallback?: () => void
  close?: () => void
}

const ConfirmDialogView: React.FC<ConfirmDialogViewProps> = ({
  title,
  message,
  className,
  yesTitle,
  noTitle,
  hideNoButton,
  confirmKind,
  callback,
  rejectCallback,
  close
}) => {
  const noButtonRef = useRef<HTMLButtonElement>(null)
  const yesButtonRef = useRef<HTMLButtonElement>(null)
  const { alert: alertZIndex } = useModalZIndex()

  useEffect(() => {
    // Focus the "No"/reject button by default (safer action), or "Yes" if No is hidden
    const focusTarget = hideNoButton ? yesButtonRef.current : noButtonRef.current
    focusTarget?.focus()
  }, [hideNoButton])

  const confirm = () => {
    callback?.()
    close?.()
  }

  const reject = () => {
    rejectCallback?.()
    close?.()
  }

  const dialogClassName = classNames('confirm-dialog', className)
  const confirmKindName = confirmKind ? sanitizeMenuItemKey(confirmKind) : ''
  const confirmWrapperTestId = confirmKindName
    ? `cfm-dialog-confirm-${confirmKindName}`
    : 'cfm-dialog-confirm'

  return (
    <ModalDialogView title={title || tr('~CONFIRM_DIALOG.TITLE')} close={reject} zIndex={alertZIndex}>
      <div className={dialogClassName} data-testid={confirmWrapperTestId}>
        <DialogMessageView
          className="confirm-dialog-message"
          testId="cfm-dialog-confirm-message"
          message={message}
        />
        <div className="buttons">
          <button
            ref={yesButtonRef}
            data-testid="cfm-dialog-confirm-yes-button"
            onClick={confirm}
          >
            {yesTitle || tr('~CONFIRM_DIALOG.YES')}
          </button>
          {!hideNoButton && (
            <button
              ref={noButtonRef}
              data-testid="cfm-dialog-confirm-no-button"
              onClick={reject}
            >
              {noTitle || tr('~CONFIRM_DIALOG.NO')}
            </button>
          )}
        </div>
      </div>
    </ModalDialogView>
  )
}

export default ConfirmDialogView
