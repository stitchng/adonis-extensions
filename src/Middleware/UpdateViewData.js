'use strict'

class UpdateViewData {
  constructor (Config) {
    this.minifyHtml = Boolean(Config.get('extension.minifyHTML', false))
    this.extraSecurityHeaders = Config.get('extension.extraSecurityHeaders', {}) || {}
  }

  async handle ({ request, response, view }, next) {
    /* @NOTE: `ctx.view` only exists when the AdonisJS `ViewProvider` is registered */
    if (view && typeof view.share === 'function') {
      view.share({
        full_year: `${(new Date()).getFullYear()}`,
        origin: typeof request.origin === 'function'
          ? request.origin()
          : `${request.protocol()}://${request.hostname()}`
      })
    }

    if (response && this.extraSecurityHeaders instanceof Object) {
      for (const header of Object.keys(this.extraSecurityHeaders)) {
        const value = this.extraSecurityHeaders[header]

        if (value !== undefined && value !== null && value !== '') {
          /* @HINT: `safeHeader()` never overrides a header already set by the app */
          response.safeHeader(header, value)
        }
      }
    }

    await next()
  }
}

module.exports = UpdateViewData
