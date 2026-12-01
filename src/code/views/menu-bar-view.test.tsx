import { fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import MenuBarViewComponent from './menu-bar-view'

// Cast to override the inferred props type for testing
const MenuBarView = MenuBarViewComponent as unknown as React.ComponentType<{
  client: {
    appOptions: {
      appIcon?: string
      appName?: string
      appFocusRingIcon?: string
      secondaryLogo?: { url: string, alt?: string }
      ui: {
        menuBar?: {
          subMenuExpandIcon?: string
        }
      }
    }
    state: {
      metadata?: {
        name?: string
      }
    }
    _ui: {
      menu: {
        options?: {
          menuAnchorIcon?: string
          menuAnchorName?: string
        }
      }
      listen: (callback: (event: any) => void) => void
    }
    rename: (metadata: any, filename: string) => void
    setInitialFilename: (filename: string) => void
    changeLanguage: (langCode: string, callback: () => void) => void
  }
  options: {
    info?: string
    onInfoClick?: () => void
    languageMenu?: {
      options: Array<{ langCode: string, label?: string, flag?: string }>
      onLangChanged?: () => void
      withBorder?: boolean
    }
    languageAnchorIcon?: string
    otherMenus?: Array<{
      menu: any[]
      menuAnchorIcon?: string
      menuAnchorName?: string
      className?: string
    }>
    clientToolBarPosition?: string
  }
  items: Array<{
    name: string
    action?: () => void
    enabled?: boolean
  }>
  filename?: string
  provider?: {
    isAuthorizationRequired: () => boolean
    authorized: () => boolean
    renderUser: () => React.ReactNode
  }
  fileStatus?: {
    type: string
    message: string
  }
}>

// Use fake timers to handle setTimeout in focusFilename
beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  // Clear any pending timers without running them (avoids errors from unmounted components)
  jest.clearAllTimers()
  jest.useRealTimers()
})

describe('MenuBarView', () => {
  const createMockClient = (overrides = {}) => ({
    appOptions: {
      appIcon: '/test-icon.png',
      ui: {
        menuBar: {}
      }
    },
    state: {
      metadata: {
        name: 'test-document'
      }
    },
    _ui: {
      menu: {
        options: {
          menuAnchorIcon: '/menu-icon.png',
          menuAnchorName: 'File'
        }
      },
      listen: jest.fn()
    },
    rename: jest.fn(),
    setInitialFilename: jest.fn(),
    changeLanguage: jest.fn(),
    ...overrides
  })

  const createMockOptions = (overrides: Record<string, any> = {}): Record<string, any> => ({
    info: undefined,
    onInfoClick: undefined,
    languageMenu: undefined,
    otherMenus: undefined,
    ...overrides
  })

  const createMockItems = () => [
    { name: 'New', action: jest.fn() },
    { name: 'Open', action: jest.fn() },
    { name: 'Save', action: jest.fn() }
  ]

  it('should render menu bar structure', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    expect(document.querySelector('.menu-bar')).toBeInTheDocument()
    expect(document.querySelector('.menu-bar-left')).toBeInTheDocument()
    expect(document.querySelector('.menu-bar-center')).toBeInTheDocument()
    expect(document.querySelector('.menu-bar-right')).toBeInTheDocument()
  })

  it('should render filename when provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="my-document"
      />
    )

    expect(screen.getByText('my-document')).toBeInTheDocument()
  })

  it('should render "Untitled Document" when no filename provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename=""
      />
    )

    expect(screen.getByText('Untitled Document')).toBeInTheDocument()
  })

  it('should render file menu with items', async () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    // Open the menu to see items (React Aria renders menu items on demand)
    const fileButton = screen.getByRole('button', { name: /File/i })
    expect(fileButton).toBeInTheDocument()
    fireEvent.click(fileButton)
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()
    expect(screen.getByText('Save')).toBeInTheDocument()
  })

  it('should enter edit mode when filename clicked', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const filenameSpan = screen.getByText('test-doc')
    fireEvent.click(filenameSpan)

    // After click, should have an input for editing
    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    expect(input).toBeInTheDocument()
    expect(input.value).toBe('test-doc')
  })

  it('should call rename when Enter pressed during edit', () => {
    const mockClient = createMockClient()
    render(
      <MenuBarView
        client={mockClient}
        options={createMockOptions()}
        items={createMockItems()}
        filename="old-name"
      />
    )

    // Click filename to enter edit mode
    const filenameSpan = screen.getByText('old-name')
    fireEvent.click(filenameSpan)

    // Advance timers to complete the setTimeout for focus
    jest.runAllTimers()

    // Get the input and change value
    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'new-name' } })

    // Press Enter
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(mockClient.rename).toHaveBeenCalledWith(
      mockClient.state.metadata,
      'new-name'
    )
  })

  it('should cancel edit when Escape pressed', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="original-name"
      />
    )

    // Click filename to enter edit mode
    const filenameSpan = screen.getByText('original-name')
    fireEvent.click(filenameSpan)

    // Advance timers to complete the setTimeout for focus
    jest.runAllTimers()

    // Get the input and change value
    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'changed-name' } })

    // Press Escape
    fireEvent.keyDown(input, { key: 'Escape' })

    // Should exit edit mode and show original name
    expect(screen.getByText('original-name')).toBeInTheDocument()
    expect(document.querySelector('.menu-bar-content-filename input')).not.toBeInTheDocument()
  })

  it('should render app logo', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    const logo = document.querySelector('.app-logo') as HTMLImageElement
    expect(logo).toBeInTheDocument()
    expect(logo.src).toContain('test-icon.png')
  })

  it('should call onInfoClick when logo clicked', () => {
    const mockOnInfoClick = jest.fn()
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions({ onInfoClick: mockOnInfoClick })}
        items={createMockItems()}
      />
    )

    const logo = document.querySelector('.app-logo') as HTMLImageElement
    fireEvent.click(logo)

    expect(mockOnInfoClick).toHaveBeenCalledTimes(1)
  })

  it('should render info text when provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions({ info: 'App Version 1.0' })}
        items={createMockItems()}
      />
    )

    expect(screen.getByText('App Version 1.0')).toBeInTheDocument()
  })

  it('should render file status when provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        fileStatus={{ type: 'saving', message: 'Saving...' }}
      />
    )

    expect(screen.getByText('Saving...')).toBeInTheDocument()
    expect(document.querySelector('.menu-bar-file-status.saving')).toBeInTheDocument()
  })

  it('should render language menu when provided', () => {
    const languageMenu = {
      options: [
        { langCode: 'en', label: 'English' },
        { langCode: 'es', label: 'Español' }
      ],
      onLangChanged: jest.fn()
    }

    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions({ languageMenu, languageAnchorIcon: '/lang-icon.png' })}
        items={createMockItems()}
      />
    )

    expect(document.querySelector('.lang-menu')).toBeInTheDocument()
  })

  it('should render other menus when provided', () => {
    const otherMenus = [{
      menu: [{ name: 'Settings', action: jest.fn() }],
      menuAnchorIcon: '/help-icon.png',
      menuAnchorName: 'Options',
      className: 'options-menu'
    }]

    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions({ otherMenus })}
        items={createMockItems()}
      />
    )

    // Check that the menu anchor is rendered
    expect(screen.getByText('Options')).toBeInTheDocument()
    // Check that menu has correct class
    expect(document.querySelector('.options-menu')).toBeInTheDocument()
  })

  it('should render authorized user when provider is authorized', () => {
    const mockProvider = {
      isAuthorizationRequired: () => true,
      authorized: () => true,
      renderUser: () => <span data-testid="user-info">User Name</span>
    }

    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        provider={mockProvider}
      />
    )

    expect(screen.getByTestId('user-info')).toBeInTheDocument()
    expect(screen.getByText('User Name')).toBeInTheDocument()
  })

  it('should not render user when provider is not authorized', () => {
    const mockProvider = {
      isAuthorizationRequired: () => true,
      authorized: () => false,
      renderUser: () => <span data-testid="user-info">User Name</span>
    }

    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        provider={mockProvider}
      />
    )

    expect(screen.queryByTestId('user-info')).not.toBeInTheDocument()
  })

  it('should apply toolbar-position-left class when specified', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions({ clientToolBarPosition: 'left' })}
        items={createMockItems()}
      />
    )

    expect(document.querySelector('.menu-bar.toolbar-position-left')).toBeInTheDocument()
  })

  it('should return focus to filename button after Enter confirms rename', () => {
    const mockClient = createMockClient()
    render(
      <MenuBarView
        client={mockClient}
        options={createMockOptions()}
        items={createMockItems()}
        filename="my-doc"
      />
    )

    fireEvent.click(screen.getByText('my-doc'))
    jest.runAllTimers()

    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'new-name' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    jest.runAllTimers()

    const filenameButton = document.querySelector('.content-filename') as HTMLButtonElement
    expect(filenameButton).toBeInTheDocument()
    expect(document.activeElement).toBe(filenameButton)
  })

  it('should return focus to filename button after Escape cancels edit', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="my-doc"
      />
    )

    fireEvent.click(screen.getByText('my-doc'))
    jest.runAllTimers()

    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    fireEvent.keyDown(input, { key: 'Escape' })
    jest.runAllTimers()

    const filenameButton = document.querySelector('.content-filename') as HTMLButtonElement
    expect(filenameButton).toBeInTheDocument()
    expect(document.activeElement).toBe(filenameButton)
  })

  it('should not call rename when filename is empty after edit', () => {
    const mockClient = createMockClient()
    render(
      <MenuBarView
        client={mockClient}
        options={createMockOptions()}
        items={createMockItems()}
        filename="original"
      />
    )

    // Click filename to enter edit mode
    fireEvent.click(screen.getByText('original'))

    // Advance timers to complete the setTimeout for focus
    jest.runAllTimers()

    // Clear the input
    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    fireEvent.change(input, { target: { value: '' } })

    // Press Enter with empty value
    fireEvent.keyDown(input, { key: 'Enter' })

    // Should not call rename
    expect(mockClient.rename).not.toHaveBeenCalled()
  })

  it('should have toolbar role with translatable aria-label', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    const toolbar = screen.getByRole('toolbar')
    expect(toolbar).toBeInTheDocument()
    expect(toolbar).toHaveAttribute('aria-label', 'Menu bar')
  })

  it('should have only one button with tabIndex=0 (roving tabindex)', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')
    const tabbableButtons = Array.from(buttons).filter(b => b.tabIndex === 0)
    expect(tabbableButtons).toHaveLength(1)
    expect(tabbableButtons[0]).toBe(buttons[0])
  })

  it('should move focus right with ArrowRight', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')

    // Focus first button
    ;(buttons[0] as HTMLElement).focus()
    expect(document.activeElement).toBe(buttons[0])

    // ArrowRight should move to second button
    fireEvent.keyDown(buttons[0], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(buttons[1])
    expect(buttons[0].tabIndex).toBe(-1)
    expect(buttons[1].tabIndex).toBe(0)
  })

  it('should move focus left with ArrowLeft', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')

    // Focus second button
    ;(buttons[1] as HTMLElement).focus()

    // ArrowLeft should move to first button
    fireEvent.keyDown(buttons[1], { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(buttons[0])
    expect(buttons[0].tabIndex).toBe(0)
    expect(buttons[1].tabIndex).toBe(-1)
  })

  it('should stop at last item on ArrowRight (no wrap)', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')
    const lastButton = buttons[buttons.length - 1] as HTMLElement

    // Focus last button
    lastButton.focus()

    // ArrowRight should stay on last button
    fireEvent.keyDown(lastButton, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(lastButton)
  })

  it('should stop at first item on ArrowLeft (no wrap)', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')

    // Focus first button
    ;(buttons[0] as HTMLElement).focus()

    // ArrowLeft should stay on first button
    fireEvent.keyDown(buttons[0], { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(buttons[0])
  })

  it('should not intercept arrow keys when editing filename', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    // Enter edit mode
    fireEvent.click(screen.getByText('test-doc'))
    jest.runAllTimers()

    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    expect(input).toBeInTheDocument()

    // ArrowRight on input should not move focus away
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(input)
  })

  it('should move focus to first item on Home key', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')
    const lastButton = buttons[buttons.length - 1] as HTMLElement

    lastButton.focus()
    fireEvent.keyDown(lastButton, { key: 'Home' })
    expect(document.activeElement).toBe(buttons[0])
  })

  it('should move focus to last item on End key', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    const toolbar = screen.getByRole('toolbar')
    const buttons = toolbar.querySelectorAll<HTMLElement>('[data-toolbar-item]')

    ;(buttons[0] as HTMLElement).focus()
    fireEvent.keyDown(buttons[0], { key: 'End' })
    expect(document.activeElement).toBe(buttons[buttons.length - 1])
  })

  it('should have aria-label on filename input when editing', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )

    fireEvent.click(screen.getByText('test-doc'))
    jest.runAllTimers()

    const input = document.querySelector('.menu-bar-content-filename input') as HTMLInputElement
    expect(input).toHaveAttribute('aria-label', 'Document name')
  })

  it('should use appName in logo button aria-label', () => {
    render(
      <MenuBarView
        client={createMockClient({
          appOptions: {
            appIcon: '/test-icon.png',
            appName: 'CODAP',
            ui: { menuBar: {} }
          }
        })}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    expect(screen.getByRole('button', { name: 'About CODAP' })).toBeInTheDocument()
  })

  it('should use generic label when appName not provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    expect(screen.getByRole('button', { name: 'About this application' })).toBeInTheDocument()
  })

  it('should render custom focus ring icon when appFocusRingIcon provided', () => {
    render(
      <MenuBarView
        client={createMockClient({
          appOptions: {
            appIcon: '/test-icon.png',
            appFocusRingIcon: '/focus-ring.svg',
            ui: { menuBar: {} }
          }
        })}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    const logoWrapper = document.querySelector('.app-logo-wrapper')
    expect(logoWrapper).toHaveClass('has-focus-ring-icon')
    const focusRing = document.querySelector('.logo-focus-ring') as HTMLImageElement
    expect(focusRing).toBeInTheDocument()
    expect(focusRing.src).toContain('focus-ring.svg')
  })

  it('should not render focus ring icon when appFocusRingIcon not provided', () => {
    render(
      <MenuBarView
        client={createMockClient()}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    const logoWrapper = document.querySelector('.app-logo-wrapper')
    expect(logoWrapper).not.toHaveClass('has-focus-ring-icon')
    expect(document.querySelector('.logo-focus-ring')).not.toBeInTheDocument()
  })

  describe('secondary logo', () => {
    const kMarkup = '<img src=x onerror=alert(1)>'
    const menuBarWithSecondaryLogo = (secondaryLogo?: { url: string, alt?: string }) => (
      <MenuBarView
        client={createMockClient({
          appOptions: { appIcon: '/test-icon.png', appName: 'CODAP', secondaryLogo, ui: { menuBar: {} } }
        })}
        options={createMockOptions()}
        items={createMockItems()}
        filename="test-doc"
      />
    )
    const renderWithSecondaryLogo = (secondaryLogo?: { url: string, alt?: string }) =>
      render(menuBarWithSecondaryLogo(secondaryLogo))

    it('renders after the About button, outside it, with its own alt text', () => {
      renderWithSecondaryLogo({ url: '/partner.png', alt: 'Example Partner' })
      const aboutButton = screen.getByTestId('cfm-menu-bar-app-button')
      const logo = screen.getByRole('img', { name: 'Example Partner' })
      expect(logo).toHaveAttribute('src', '/partner.png')
      expect(aboutButton.nextElementSibling).toBe(logo)
      expect(aboutButton).not.toContainElement(logo)
      expect(aboutButton).toHaveAccessibleName('About CODAP')
    })

    it('is not focusable and is not a toolbar item', () => {
      renderWithSecondaryLogo({ url: '/partner.png', alt: 'Example Partner' })
      const logo = screen.getByTestId('cfm-menu-bar-secondary-logo')
      expect(logo).not.toHaveAttribute('tabindex')
      expect(logo).not.toHaveAttribute('data-toolbar-item')
      const items = screen.getByRole('toolbar').querySelectorAll('[data-toolbar-item]')
      expect(items[items.length - 1]).toBe(screen.getByTestId('cfm-menu-bar-app-button'))
    })

    it('shows markup in its alt text as text', () => {
      renderWithSecondaryLogo({ url: '/partner.png', alt: kMarkup })
      expect(screen.getByTestId('cfm-menu-bar-secondary-logo')).toHaveAttribute('alt', kMarkup)
      expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0)
    })

    it('is hidden when it fails to load', () => {
      renderWithSecondaryLogo({ url: '/missing.png', alt: 'Example Partner' })
      fireEvent.error(screen.getByTestId('cfm-menu-bar-secondary-logo'))
      expect(screen.queryByTestId('cfm-menu-bar-secondary-logo')).not.toBeInTheDocument()
    })

    it('stays hidden when it re-renders with the url that failed', () => {
      const { rerender } = renderWithSecondaryLogo({ url: '/missing.png', alt: 'Example Partner' })
      fireEvent.error(screen.getByTestId('cfm-menu-bar-secondary-logo'))
      rerender(menuBarWithSecondaryLogo({ url: '/missing.png', alt: 'Example Partner' }))
      expect(screen.queryByTestId('cfm-menu-bar-secondary-logo')).not.toBeInTheDocument()
    })

    it.each([
      ['an empty alt', ''],
      ['no alt', undefined]
    ])('is decorative with %s', (_label, alt) => {
      renderWithSecondaryLogo({ url: '/partner.png', alt })
      expect(screen.getByTestId('cfm-menu-bar-secondary-logo')).toHaveAttribute('alt', '')
    })

    it('shows a new url after an earlier one failed to load', () => {
      const { rerender } = renderWithSecondaryLogo({ url: '/missing.png', alt: 'Example Partner' })
      fireEvent.error(screen.getByTestId('cfm-menu-bar-secondary-logo'))
      rerender(menuBarWithSecondaryLogo({ url: '/partner.png', alt: 'Example Partner' }))
      expect(screen.getByTestId('cfm-menu-bar-secondary-logo')).toHaveAttribute('src', '/partner.png')
    })

    it.each([
      ['without the option', undefined],
      ['with an empty url', { url: '', alt: 'Example Partner' }]
    ])('adds nothing to the menu bar %s', (_label, secondaryLogo) => {
      renderWithSecondaryLogo(secondaryLogo)
      const center = document.querySelector('.menu-bar-center') as HTMLElement
      expect(Array.from(center.children)).toEqual([screen.getByTestId('cfm-menu-bar-app-button')])
    })
  })

  it('should register UI listener on mount', () => {
    const mockListen = jest.fn()
    const mockClient = createMockClient({
      _ui: {
        menu: { options: {} },
        listen: mockListen
      }
    })

    render(
      <MenuBarView
        client={mockClient}
        options={createMockOptions()}
        items={createMockItems()}
      />
    )

    expect(mockListen).toHaveBeenCalledTimes(1)
  })
})
