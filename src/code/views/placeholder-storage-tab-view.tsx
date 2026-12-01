import React from 'react'
import tr from '../utils/translate'
import type PlaceholderStorageProvider from '../providers/placeholder-storage-provider'

interface PlaceholderStorageTabProps {
  provider: PlaceholderStorageProvider
  close: () => void
}

const PlaceholderStorageTab: React.FC<PlaceholderStorageTabProps> = ({ provider, close }) => {
  return (
    <div className="dialogTab placeholderStorage" data-testid="cfm-placeholder-storage-panel">
      <p className="placeholder-storage-message" data-testid="cfm-placeholder-storage-message">
        {provider.message()}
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
