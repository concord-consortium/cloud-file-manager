import React from 'react'
import tr from '../utils/translate'
import { ProviderInterface } from '../providers/provider-interface'

interface PlaceholderStorageTabProps {
  provider: ProviderInterface
  close: () => void
}

const PlaceholderStorageTab: React.FC<PlaceholderStorageTabProps> = ({ provider, close }) => {
  return (
    <div className="dialogTab placeholderStorage" data-testid="cfm-placeholder-storage-panel">
      <p className="placeholder-storage-message" data-testid="cfm-placeholder-storage-message">
        {tr('~PLACEHOLDER_STORAGE.MESSAGE', { label: tr(provider.displayName ?? '') })}
      </p>
      <div className="buttons">
        <button
          className="cancel"
          data-testid="cfm-placeholder-storage-cancel-button"
          onClick={close}
        >
          {tr('~FILE_DIALOG.CANCEL')}
        </button>
      </div>
    </div>
  )
}

export default PlaceholderStorageTab
