import {
  ProviderLoadCallback,
  ProviderSaveCallback,
  ProviderInterface,
  IProviderInterfaceOpts,
  CloudMetadata,
  cloudContentFactory
}  from './provider-interface'
import { CloudFileManagerClient } from '../client'
import { createFile, getLegacyUrl } from '../utils/s3-share-provider-token-service-helper'
import { reportError } from '../utils/report-error'
import tr from '../utils/translate'

// New method for sharing read only documents using S3.
// The readWrite key must be retained in the original document
// so that the shared document can be updated.
// Based on the historical `document-store-share-provider`
class S3Provider extends ProviderInterface {
  public static Name = 's3-provider'
  client: CloudFileManagerClient
  options: IProviderInterfaceOpts
  provider: ProviderInterface
  constructor(client: CloudFileManagerClient) {
    const opts:IProviderInterfaceOpts = {
      urlDisplayName: 'S3 Provider',
      name: S3Provider.Name,
      displayName: "S3 Provider",
      capabilities: {
        save: true,
        load: true,
        // NP For now none of this stuff:
        "export": false,
        resave: false,
        list: false,
        remove: false,
        rename: false,
        close: false
      }
    }
    super(opts)
    this.options = opts
    this.client = client
  }

  save(content: any, metadata: CloudMetadata, callback: ProviderSaveCallback) {
    let payloadContent = content
    if(typeof(payloadContent) !== "string") {
      payloadContent = JSON.stringify(payloadContent)
    }

    const result = createFile({
      fileContent: payloadContent
    })

    result.then( ({publicUrl, resourceId, readWriteToken}) => {
      metadata.sharedContentSecretKey=readWriteToken
      metadata.url=publicUrl
      metadata.sharedDocumentUrl=publicUrl
      callback(publicUrl)
    })
  }

  loadFromUrl(documentUrl: string, metadata: CloudMetadata, callback: ProviderLoadCallback) {
    // Error handlers are passed as the second argument to `then()` rather than
    // as a trailing `catch()`, so that an exception thrown by the success
    // callback (i.e. by the client opening the document) isn't reported as a
    // load failure, which would invoke the callback a second time.
    return fetch(documentUrl)
      .then(response => {
        if (!response.ok) {
          callback(response.status === 404
                    ? tr("~DOCSTORE.LOAD_SHARED_404_ERROR")
                    : tr("~DOCSTORE.LOAD_SHARED_HTTP_ERROR", { status: String(response.status) }))
          return
        }
        return response.json()
          .then(data => {
            let content
            try {
              content = this.createContentFromData(data, metadata)
            } catch (e) {
              callback(`Unable to load '${metadata.name}': ${e.message}`)
              return
            }
            return callback(null, content)
          }, e => {
            // invalid JSON rejects with a SyntaxError; anything else (e.g. a
            // TypeError or AbortError) means the body couldn't be read
            callback(e instanceof SyntaxError
                      ? tr("~DOCSTORE.LOAD_SHARED_PARSE_ERROR")
                      : tr("~DOCSTORE.LOAD_SHARED_NETWORK_ERROR"))
          })
      }, () => {
        callback(tr("~DOCSTORE.LOAD_SHARED_NETWORK_ERROR"))
      })
  }

  private createContentFromData(data: any, metadata: CloudMetadata) {
    const content = cloudContentFactory.createEnvelopedCloudContent(data)
    // for documents loaded by id or other means (besides name),
    // capture the name for use in the CFM interface.
    // 'docName' at the top level for CFM-wrapped documents
    // 'name' at the top level for unwrapped documents (e.g. CODAP)
    // 'name' at the top level of 'content' for wrapped CODAP documents
    const name =
      metadata.name
      || metadata.providerData.name
      || data.docName
      || data.name
      || data.content?.name
    metadata.rename(name)
    if (metadata.name) {
      content.addMetadata({ docName: metadata.filename })
    }
    return content
  }

  private getLoadUrlFromSharedContentId(sharedDocumentId: string) {
    const urlRegex = /^http/
    const legacyIDRegex = /^(\d)+$/
    if (sharedDocumentId.match(urlRegex)) {
      return sharedDocumentId
    }
    if (sharedDocumentId.match(legacyIDRegex)) {
      return getLegacyUrl(sharedDocumentId)
    }
    reportError(`Can't find URL from sharedDocumentId: "${sharedDocumentId}"`)
    return null
  }

  load(metadata: CloudMetadata, callback: ProviderLoadCallback) {
    const id = metadata.sharedContentId
    const loadUrl = this.getLoadUrlFromSharedContentId(id)
    if(loadUrl !== null) {
      this.loadFromUrl(loadUrl, metadata, callback)
    }
    else {
      callback(`Unable to load ${id}`)
    }
  }
}

export default S3Provider
