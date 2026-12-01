import { createReactFactory } from '../create-react-factory'
import tr from '../utils/translate'
import { CFMBaseProviderOptions } from '../app-options'
import { ECapabilities, ProviderInterface, ProviderOpenCallback } from './provider-interface'
import placeholderStorageTabView from '../views/placeholder-storage-tab-view'

const PlaceholderStorageTab = createReactFactory(placeholderStorageTabView)

// A demo tab for storage the app doesn't connect to. It never stores, opens or exports anything;
// no 'auto' capability and no resave keep it from being chosen automatically or autosaved to.
class PlaceholderStorageProvider extends ProviderInterface {
  public static Name = 'placeholderStorage'

  constructor(options: CFMBaseProviderOptions) {
    super({
      name: PlaceholderStorageProvider.Name,
      displayName: options?.displayName || tr('~PROVIDER.PLACEHOLDER_STORAGE'),
      capabilities: {
        save: true,
        resave: false,
        "export": true,
        load: false,
        list: true,
        remove: false,
        rename: false,
        close: false
      }
    })
  }

  filterTabComponent(capability: ECapabilities) {
    const showsTab = [ECapabilities.list, ECapabilities.save, ECapabilities["export"]].includes(capability)
    return showsTab ? PlaceholderStorageTab : null
  }

  // the base class's openSaved raises a browser alert for a #file= link
  openSaved(openSavedParams: any, callback: ProviderOpenCallback) {
    callback(tr('~ALERT.NO_PROVIDER'))
  }
}

export default PlaceholderStorageProvider
