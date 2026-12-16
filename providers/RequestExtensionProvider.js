'use strict'

const { ServiceProvider } = require('@adonisjs/fold')
const mhash3 = require('../src/libs/murmur-hash.3.js')

const DEFAULT_CACHE_DIRECTIVES = ['no-store', 'max-age=0']

/**
 * Setup 'Cache-Control' response headers
 * taking into consideration the request
 *
 * @HINT: AdonisJS (v4.1) invokes function-based named middlewares
 * without a `this` binding, so this middleware must not rely on `this`.
 *
 * @param {Object} ctx
 * @param {Function} next
 * @param {Array} [directives]
 *
 * @return {undefined}
 */
async function cacheHeadersMiddleware (ctx, next, directives = []) {
  await next()

  const { request, response } = ctx

  /* @NOTE: AdonisJS passes `[]` when no middleware arguments are given (e.g. 'cache.headers') */
  const cacheDirectives = (Array.isArray(directives) ? directives : [])
    .map((directive) => String(directive).trim())
    .filter((directive) => directive.length > 0)

  if (request.isMethodCacheable() || !response.isEmpty()) {
    setDirectives(response, cacheDirectives.length ? cacheDirectives : DEFAULT_CACHE_DIRECTIVES)
  }
}

/**
 * Write the `Cache-Control` header if the response
 * hasn't been sent yet.
 *
 * @param {Object} response
 * @param {Array} directives
 *
 * @return {undefined}
 */
function setDirectives (response, directives) {
  if (response.isPending) {
    response.header('Cache-Control', directives.join(', '))
  }
}

/**
 * Converts a route name pattern (e.g. 'analytics.*') into an anchored regex
 *
 * @param {String} pattern
 *
 * @return {RegExp}
 */
function routeNamePatternToRegExp (pattern) {
  const escaped = String(pattern)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '.*')

  return new RegExp(`^${escaped}$`)
}

class RequestExtensionProvider extends ServiceProvider {
  /**
   * Kept for backwards compatibility.
   *
   * @method cacheHeadersMiddleware
   */
  cacheHeadersMiddleware (ctx, next, directives) {
    return cacheHeadersMiddleware(ctx, next, directives)
  }

  /**
   * Kept for backwards compatibility.
   *
   * @method setDirectives
   */
  setDirectives (ctx, directives) {
    return setDirectives(ctx.response, directives)
  }

  /**
   * Register namespaces to the IoC container
   *
   * @method register
   *
   * @return {void}
   */
  register () {
    // ....
  }

  /**
   * Attach context getter when all providers have
   * been registered
   *
   * @method boot
   *
   * @return {void}
   */
  boot () {
    const Request = this.app.use('Adonis/Src/Request')
    const Server = this.app.use('Adonis/Src/Server')
    const RouteManager = this.app.use('Adonis/Src/Route')

    Server.registerNamed({ 'cache.headers': cacheHeadersMiddleware })

    Request.getter('currentTime', function () {
      return Date.now()
    })

    Request.macro('hasJsonBody', function () {
      return (this.is(['json', 'html']) === 'json')
    })

    Request.macro('expectsJsonBody', function () {
      return (this.accepts(['html', 'json']) === 'json')
    })

    Request.macro('currentRoute', function () {
      /* @NOTE: AdonisJS `request.url()` already excludes the query string */
      const route = RouteManager.match(this.url(), this.method().toUpperCase(), this.hostname())

      const current = (route ? route.route.toJSON() : { name: '', route: null, verbs: [], middleware: [], handler: null, domain: null })

      current.isNamed = function (...patterns) {
        const routeName = this.name

        if (!routeName) {
          return false
        }

        return patterns.some((pattern) => {
          return pattern === routeName || routeNamePatternToRegExp(pattern).test(routeName)
        })
      }

      return current
    })

    Request.macro('isMethodCacheable', function () {
      const method = this.method().toLowerCase()

      return (method === 'get' || method === 'head')
    })

    Request.macro('fingerprint', function (unique = true) {
      // If requests exceed 1 billion, collision may occur (at a rate: 2%)

      const currentRoute = this.currentRoute()
      const method = this.method()

      if (currentRoute.route === null) {
        return null
      }

      let cookies = this.cookies()
      let requestParams = this.isMethodCacheable() ? this.get() : this.all()

      if (!(requestParams instanceof Object)) {
        requestParams = {}
      }

      if (!(cookies instanceof Object)) {
        cookies = {}
      }

      const key = ([].concat(
        (unique === true ? [method] : currentRoute.verbs),
        [
          currentRoute.domain,
          this.url(),
          this.ip(),
          String(this.ajax()),
          this.language(['en', 'fr', 'cn', 'dk', 'de', 'jp', 'ma', 'ru', 'ye']),
          Object.keys(cookies).join('|'),
          Object.keys(requestParams).join('|'),
          Object.values(requestParams).map(
            (bit) => (typeof bit === 'object' ? JSON.stringify(bit) : String(bit))
          ).join('|'),
          Object.values(cookies).map(
            (bit) => (typeof bit === 'object' ? JSON.stringify(bit) : String(bit))
          ).join('|')
        ]
      ).filter(piece => Boolean(piece)).join('|'))

      /* @HINT: `hashString()` walks UTF-16 code units, so it needs `key.length` (not the byte length) */
      const hash = mhash3.hashString(key, key.length, 150)

      return (hash >>> 0).toString(16)
    })

    Request.macro('referer', function () {
      return this.header('Referer') || this.header('Referrer')
    })

    Request.macro('port', function () {
      const defaultPort = this.secure() ? 443 : 80
      const host = String(this.header('Host', '') || '')
      const hostPortMatch = /:(\d+)$/.exec(host)
      let port = null

      if (hostPortMatch) {
        port = Number(hostPortMatch[1])
      } else if (!host) {
        /* @NOTE: no `Host` header; fall back to the (server-side) local port of the socket */
        const socket = this.request.socket || this.request.connection || {}
        port = socket.localPort || null
      }

      if (!port || port === defaultPort) {
        return ''
      }

      return String(port)
    })

    Request.macro('origin', function () {
      const port = this.port()

      return `${this.protocol()}://${this.hostname()}${port !== '' ? ':' + port : ''}`
    })

    Request.macro('userAgent', function () {
      return this.header('User-Agent')
    })

    Request.macro('hasHeader', function (headerText) {
      return (typeof this.header(headerText, null) === 'string')
    })
  }
}

RequestExtensionProvider.cacheHeadersMiddleware = cacheHeadersMiddleware

module.exports = RequestExtensionProvider
