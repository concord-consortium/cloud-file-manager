import React, { createContext, useContext, useMemo } from 'react'
import { CFMModalZIndexOptions } from '../app-options'

export interface ModalZIndex {
  dialog: number
  alert: number
}

const kDefaultDialogZIndex = 10
const kDefaultAlertZIndex = 500
const kMinAlertOffset = 5

// Fills in the defaults and keeps alerts above dialogs. Each modal uses a few z-index values
// above its own (its content sits one above its overlay), so alerts are kept well clear of them.
export function resolveModalZIndex(options?: CFMModalZIndexOptions): ModalZIndex {
  const dialog = options?.dialog ?? kDefaultDialogZIndex
  const alert = Math.max(options?.alert ?? kDefaultAlertZIndex, dialog + kMinAlertOffset)
  return { dialog, alert }
}

const ModalZIndexContext = createContext<ModalZIndex>(resolveModalZIndex())

interface ModalZIndexProviderProps {
  options?: CFMModalZIndexOptions
}

export const ModalZIndexProvider: React.FC<ModalZIndexProviderProps> = ({ options, children }) => {
  const { dialog, alert } = options ?? {}
  const value = useMemo(() => resolveModalZIndex({ dialog, alert }), [dialog, alert])
  return <ModalZIndexContext.Provider value={value}>{children}</ModalZIndexContext.Provider>
}

export const useModalZIndex = () => useContext(ModalZIndexContext)
