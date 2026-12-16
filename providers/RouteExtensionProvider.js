'use strict'

const { ServiceProvider } = require('@adonisjs/fold')
const { InvalidArgumentException } = require('@adonisjs/generic-exceptions')
const RouteMisMatchException = require('../src/Exceptions/RouteMisMatchException.js')

/**
 * Serializes route param matchers so they survive AdonisJS's
 * named middleware argument parsing (which splits on ',', ':' and '|')
 *
 * @param {Object} matchers
 *
 * @return {String}
 */
function encodeMatchers (matchers) {
  return encodeURIComponent(JSON.stringify(matchers))
}

/**
 * @param {String} encodedMatchers
 *
 * @return {Object}
 */
function decodeMatchers (encodedMatchers) {
  const decoded = JSON.parse(decodeURIComponent(encodedMatchers))
  return (decoded instanceof Object) ? decoded : {}
}

/**
 * Builds a `RegExp` from a serialized matcher
 *
 * @param {String|Object} matcher
 *
 * @return {RegExp|null}
 */
function toRegExp (matcher) {
  if (typeof matcher === 'string') {
    /* @NOTE: format used by versions <= 0.0.12 */
    return new RegExp(matcher)
  }

  if (matcher instanceof Object && typeof matcher.source === 'string') {
    /* @HINT: drop stateful flags ('g' & 'y') so `.test()` is always evaluated from index 0 */
    return new RegExp(matcher.source, String(matcher.flags || '').replace(/[gy]/g, ''))
  }

  return null
}

/**
 * Validates route params against the matchers passed to `Route.paramsMatch()`
 *
 * @HINT: AdonisJS (v4.1) invokes function-based named middlewares
 * without a `this` binding, so this middleware must not rely on `this`.
 *
 * @param {Object} ctx
 * @param {Function} next
 * @param {Array} [args]
 *
 * @return {undefined}
 */
async function paramsMatchMiddleware (ctx, next, [encodedMatchers = '%7B%7D'] = []) {
  const params = ctx.params || {}
  const matchers = decodeMatchers(encodedMatchers)

  for (const paramKey in matchers) {
    if (!Object.prototype.hasOwnProperty.call(matchers, paramKey)) {
      continue
    }

    const paramValue = params[paramKey]

    /* @NOTE: optional route params (e.g. '/users/:id?') may be absent */
    if (paramValue === undefined || paramValue === null || paramValue === '') {
      continue
    }

    const matcher = toRegExp(matchers[paramKey])

    if (matcher === null) {
      throw new RouteMisMatchException(`@@adonisjs/Extensions: route parameter matcher for "${paramKey}" is missing`)
    }

    if (!matcher.test(String(paramValue))) {
      throw new RouteMisMatchException(`@@adonisjs/Extensions: route parameter "${paramKey}" doesn't match`)
    }
  }

  // await next to pass the request to next middleware or controller
  await next()
}

class RouteExtensionProvider extends ServiceProvider {
  /**
   * Kept for backwards compatibility.
   *
   * @method paramsMatchMiddleware
   */
  paramsMatchMiddleware (ctx, next, args) {
    return paramsMatchMiddleware(ctx, next, args)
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
    const Route = this.app.use('Adonis/Src/Route')
    const Server = this.app.use('Adonis/Src/Server')

    Server.registerNamed({ paramsMatch: paramsMatchMiddleware })

    Route.Route.macro('paramsMatch', function (matchers = {}) {
      if (!(matchers instanceof Object)) {
        throw InvalidArgumentException.invoke('@@adonisjs/Extensions: Route.paramsMatch() expects an object of matchers')
      }

      const serializedMatchers = {}

      for (const param in matchers) {
        if (!Object.prototype.hasOwnProperty.call(matchers, param)) {
          continue
        }

        const matcher = matchers[param]

        if (!(matcher instanceof RegExp)) {
          throw InvalidArgumentException.invoke(
            `@@adonisjs/Extensions: "${param}" route parameter doesn't have a valid matcher`
          )
        }

        /* @HINT: keep the source & flags intact (e.g. escaped slashes and the 'i' flag) */
        serializedMatchers[param] = { source: matcher.source, flags: matcher.flags }
      }

      this.middleware(`paramsMatch:${encodeMatchers(serializedMatchers)}`)
      return this
    })
  }
}

RouteExtensionProvider.paramsMatchMiddleware = paramsMatchMiddleware

module.exports = RouteExtensionProvider
