describe('urlParams', () => {
  const originalLocation = window.location

  // url-params parses window.location.search when the module loads, so each test loads a fresh copy
  const loadUrlParams = (search: string): Record<string, string> => {
    delete window.location
    window.location = new URL(`https://concord.org/app/${search}`) as unknown as Location
    let params: Record<string, string> = {}
    jest.isolateModules(() => {
      params = require("./url-params")["default"]
    })
    return params
  }

  afterEach(() => {
    delete window.location
    window.location = originalLocation
  })

  it('decodes keys and values, treating "+" as a space', () => {
    expect(loadUrlParams("?lang=en-US&doc=my+doc%21")).toEqual({ lang: "en-US", doc: "my doc!" })
  })

  it('keeps malformed values undecoded instead of throwing', () => {
    expect(loadUrlParams("?lang=de&doc=a%%20b+c")).toEqual({ lang: "de", doc: "a%%20b c" })
  })
})
