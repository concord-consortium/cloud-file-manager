import React, { Fragment } from 'react'
import classNames from 'classnames'
import { dialogMessageLines } from '../utils/dialog-message-text'

interface DialogMessageViewProps {
  className: string
  testId: string
  message: unknown
}

const DialogMessageView: React.FC<DialogMessageViewProps> = ({ className, testId, message }) => {
  const lines = dialogMessageLines(message)
  return (
    <div className={classNames(className, { 'multi-line': lines.length > 1 })} data-testid={testId}>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </div>
  )
}

export default DialogMessageView
