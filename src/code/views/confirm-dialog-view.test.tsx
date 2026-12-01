import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import ConfirmDialogView from './confirm-dialog-view'

describe('ConfirmDialogView', () => {
  it('should render with default title and button labels', () => {
    render(
      <ConfirmDialogView message="Delete this file?" />
    )
    // Default title is "Are you sure?" from translation
    expect(screen.getByText('Are you sure?')).toBeInTheDocument()
    expect(screen.getByText('Delete this file?')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
  })

  it('should render with custom title', () => {
    render(
      <ConfirmDialogView title="Custom Title" message="Test" />
    )
    expect(screen.getByText('Custom Title')).toBeInTheDocument()
  })

  it('should render with custom button labels', () => {
    render(
      <ConfirmDialogView
        message="Delete file?"
        yesTitle="Delete"
        noTitle="Cancel"
      />
    )
    expect(screen.getByText('Delete')).toBeInTheDocument()
    expect(screen.getByText('Cancel')).toBeInTheDocument()
  })

  it('shows markup in the message as text', () => {
    render(
      <ConfirmDialogView message={'<img src=x onerror=alert(1)> and <em>important</em> &amp;'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-confirm-message')
    expect(messageDiv).toHaveClass('confirm-dialog-message')
    expect(messageDiv).not.toHaveClass('multi-line')
    expect(messageDiv.textContent).toBe('<img src=x onerror=alert(1)> and <em>important</em> &amp;')
    expect(messageDiv.children).toHaveLength(0)
  })

  it('turns <br> and newlines into line break elements and left-aligns the message', () => {
    render(
      <ConfirmDialogView message={'First.<br><BR/>Second.<br />Third.\nFourth.'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-confirm-message')
    expect(messageDiv.innerHTML).toBe('First.<br><br>Second.<br>Third.<br>Fourth.')
    expect(messageDiv).toHaveClass('multi-line')
  })

  it('ignores a trailing newline', () => {
    render(
      <ConfirmDialogView message={'One line.\n'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-confirm-message')
    expect(messageDiv.innerHTML).toBe('One line.')
    expect(messageDiv).not.toHaveClass('multi-line')
  })

  it('shows a non-string message as its string form, and nothing for null', () => {
    const { unmount } = render(
      <ConfirmDialogView message={new Error('Save failed')} />
    )
    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent).toBe('Error: Save failed')
    unmount()
    render(
      <ConfirmDialogView message={null} />
    )
    expect(screen.getByTestId('cfm-dialog-confirm-message').textContent).toBe('')
  })

  it('should call callback and close when Yes clicked', async () => {
    const mockCallback = jest.fn()
    const mockClose = jest.fn()
    render(
      <ConfirmDialogView
        message="Confirm?"
        callback={mockCallback}
        close={mockClose}
      />
    )

    await userEvent.click(screen.getByText('Yes'))
    expect(mockCallback).toHaveBeenCalledTimes(1)
    expect(mockClose).toHaveBeenCalledTimes(1)
  })

  it('should call rejectCallback and close when No clicked', async () => {
    const mockRejectCallback = jest.fn()
    const mockClose = jest.fn()
    render(
      <ConfirmDialogView
        message="Confirm?"
        rejectCallback={mockRejectCallback}
        close={mockClose}
      />
    )

    await userEvent.click(screen.getByText('No'))
    expect(mockRejectCallback).toHaveBeenCalledTimes(1)
    expect(mockClose).toHaveBeenCalledTimes(1)
  })

  it('should hide No button when hideNoButton is true', () => {
    render(
      <ConfirmDialogView message="Acknowledge?" hideNoButton={true} />
    )
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.queryByText('No')).not.toBeInTheDocument()
  })

  it('should apply custom className', () => {
    render(
      <ConfirmDialogView message="Test" className="custom-class" />
    )
    const dialog = document.querySelector('.confirm-dialog')
    expect(dialog).toHaveClass('custom-class')
  })

  it('should work without callbacks', async () => {
    render(
      <ConfirmDialogView message="Test" />
    )

    // Should not throw when clicking buttons
    await userEvent.click(screen.getByText('Yes'))
    expect(screen.getByText('Test')).toBeInTheDocument()
  })

  it('should focus the No button on mount', () => {
    render(
      <ConfirmDialogView message="Confirm?" />
    )
    expect(screen.getByText('No')).toHaveFocus()
  })

  it('should focus the Yes button on mount when No button is hidden', () => {
    render(
      <ConfirmDialogView message="Acknowledge?" hideNoButton={true} />
    )
    expect(screen.getByText('Yes')).toHaveFocus()
  })
})
