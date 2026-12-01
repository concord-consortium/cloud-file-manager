import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import AlertDialogView from './alert-dialog-view'

describe('AlertDialogView', () => {
  it('should render with default title', () => {
    render(
      <AlertDialogView message="Test message" />
    )
    expect(screen.getByText('Alert')).toBeInTheDocument()
    expect(screen.getByText('Test message')).toBeInTheDocument()
  })

  it('should render with custom title', () => {
    render(
      <AlertDialogView title="Custom Title" message="Test message" />
    )
    expect(screen.getByText('Custom Title')).toBeInTheDocument()
  })

  it('shows markup in the message as text', () => {
    render(
      <AlertDialogView message={'<img src=x onerror=alert(1)> and <strong>bold</strong> &amp;'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-alert-message')
    expect(messageDiv).toHaveClass('alert-dialog-message')
    expect(messageDiv).not.toHaveClass('multi-line')
    expect(messageDiv.textContent).toBe('<img src=x onerror=alert(1)> and <strong>bold</strong> &amp;')
    expect(messageDiv.children).toHaveLength(0)
  })

  it('turns <br> and newlines into line break elements and left-aligns the message', () => {
    render(
      <AlertDialogView message={'First.<br><BR/>Second.<br />Third.\nFourth.'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-alert-message')
    expect(messageDiv.innerHTML).toBe('First.<br><br>Second.<br>Third.<br>Fourth.')
    expect(messageDiv).toHaveClass('multi-line')
  })

  it('ignores a trailing newline', () => {
    render(
      <AlertDialogView message={'One line.\n'} />
    )
    const messageDiv = screen.getByTestId('cfm-dialog-alert-message')
    expect(messageDiv.innerHTML).toBe('One line.')
    expect(messageDiv).not.toHaveClass('multi-line')
  })

  it('shows a non-string message as its string form, and nothing for null', () => {
    const { unmount } = render(
      <AlertDialogView message={new Error('Save failed')} />
    )
    expect(screen.getByTestId('cfm-dialog-alert-message').textContent).toBe('Error: Save failed')
    unmount()
    render(
      <AlertDialogView message={null} />
    )
    expect(screen.getByTestId('cfm-dialog-alert-message').textContent).toBe('')
  })

  it('should call close and callback when close button clicked', async () => {
    const mockClose = jest.fn()
    const mockCallback = jest.fn()
    render(
      <AlertDialogView
        message="Test"
        close={mockClose}
        callback={mockCallback}
      />
    )

    await userEvent.click(screen.getByText('Close'))
    expect(mockClose).toHaveBeenCalledTimes(1)
    expect(mockCallback).toHaveBeenCalledTimes(1)
  })

  it('should work without close callback', async () => {
    const mockCallback = jest.fn()
    render(
      <AlertDialogView message="Test" callback={mockCallback} />
    )

    await userEvent.click(screen.getByText('Close'))
    expect(mockCallback).toHaveBeenCalledTimes(1)
  })

  it('should work without any callbacks', async () => {
    render(
      <AlertDialogView message="Test" />
    )

    // Should not throw when clicking close
    await userEvent.click(screen.getByText('Close'))
    expect(screen.getByText('Test')).toBeInTheDocument()
  })

  it('should have aria-labelledby linking to title', () => {
    render(<AlertDialogView message="Test" />)
    const dialog = screen.getByRole('dialog')
    const titleId = dialog.getAttribute('aria-labelledby')
    expect(titleId).toBeTruthy()
    const titleEl = document.getElementById(titleId!)
    expect(titleEl).toHaveTextContent('Alert')
  })

  it('should have accessible close button', () => {
    const mockClose = jest.fn()
    render(<AlertDialogView message="Test" close={mockClose} />)
    const closeBtn = screen.getByLabelText('Close')
    expect(closeBtn.tagName).toBe('BUTTON')
  })

  it('should focus the Close button on mount', () => {
    render(<AlertDialogView message="Test" />)
    expect(screen.getByText('Close')).toHaveFocus()
  })
})
