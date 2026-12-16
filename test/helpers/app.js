'use strict'

/*
 * adonis-extensions
 *
 * Boots a real AdonisJS 4.1 application (AppProvider + ViewProvider from
 * `@adonisjs/framework`) so the extensions are tested against the actual
 * Request, Response, Route, Server & View classes, not hand-rolled mocks.
 */

const path = require('path')
const http = require('http')
const { ioc } = require('@adonisjs/fold')
const { Config, Helpers, Env, Logger, setupResolver } = require('@adonisjs/sink')

const AppProvider = require('@adonisjs/framework/providers/AppProvider')
const ViewProvider = require('@adonisjs/framework/providers/ViewProvider')
const ValidatorProvider = require('@adonisjs/validator/providers/ValidatorProvider')

const RequestExtensionProvider = require('../../providers/RequestExtensionProvider.js')
const ResponseExtensionProvider = require('../../providers/ResponseExtensionProvider.js')
const RouteExtensionProvider = require('../../providers/RouteExtensionProvider.js')
const ViewExtensionProvider = require('../../providers/ViewExtensionProvider.js')
const ValidationExtensionProvider = require('../../providers/ValidationExtensionProvider.js')

let booted = false

/**
 * Default config for tests. Each test can tweak it with `Config.set()`
 */
function defaultConfig (config) {
  config.set('app.appKey', 'a'.repeat(32))
  config.set('app.http.etag', false)
  config.set('app.http.compression.enabled', false)
  config.set('app.http.compression.algo', 'gzip')
  config.set('app.views.cache', false)
  config.set('extension.chunkedResponse', false)
  config.set('extension.minifyHTML', false)
  config.set('extension.extraSecurityHeaders', {
    'Referrer-Policy': 'origin-when-cross-origin'
  })
}

/**
 * Boots the IoC container (once per process)
 *
 * @return {Object} ioc
 */
function boot () {
  if (booted) {
    return ioc
  }

  setupResolver()

  const providers = [
    new AppProvider(ioc),
    new ViewProvider(ioc),
    new RequestExtensionProvider(ioc),
    new ResponseExtensionProvider(ioc),
    new RouteExtensionProvider(ioc),
    new ViewExtensionProvider(ioc),
    new ValidationExtensionProvider(ioc)
  ]

  providers.forEach((provider) => provider.register())

  /* @NOTE: `ValidatorProvider.boot()` needs `@adonisjs/ace`; only its 'Adonis/Addons/Validator' binding is needed here */
  const validatorProvider = new ValidatorProvider(ioc)
  validatorProvider.register()

  /* @NOTE: swap the file-system based bindings with in-memory fakes */
  ioc.singleton('Adonis/Src/Helpers', () => new Helpers(path.join(__dirname, 'app')))
  ioc.singleton('Adonis/Src/Env', () => new Env())
  ioc.singleton('Adonis/Src/Logger', () => new Logger())
  ioc.singleton('Adonis/Src/Config', () => {
    const config = new Config()
    defaultConfig(config)
    return config
  })

  providers.forEach((provider) => provider.boot && provider.boot())

  ioc.use('Adonis/Src/Server').bindExceptionHandler('Adonis/Exceptions/BaseExceptionHandler')

  booted = true
  return ioc
}

/**
 * Resets per-test state (routes, config & global middleware)
 *
 * @return {void}
 */
function reset () {
  const app = boot()
  const Route = app.use('Adonis/Src/Route')
  const Server = app.use('Adonis/Src/Server')

  Route.list().splice(0)
  Server._middleware._middleware.global.splice(0)
  defaultConfig(app.use('Adonis/Src/Config'))
}

/**
 * Starts an http server backed by the AdonisJS `Server`
 *
 * @return {Promise<http.Server>}
 */
function listen () {
  const Server = boot().use('Adonis/Src/Server')
  const server = http.createServer(Server.handle.bind(Server))

  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

/**
 * Makes an http request and buffers the (raw, undecoded) response
 *
 * @param {http.Server} server
 * @param {Object} options
 *
 * @return {Promise<Object>}
 */
function request (server, { method = 'GET', path: urlPath = '/', headers = {}, body = null, onChunk = null } = {}) {
  return new Promise((resolve, reject) => {
    const { port } = server.address()
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, (res) => {
      const chunks = []

      res.on('data', (chunk) => {
        chunks.push(chunk)
        if (typeof onChunk === 'function') {
          onChunk(chunk, res)
        }
      })
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }))
      res.on('error', reject)
    })

    req.on('error', reject)

    if (body !== null) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body))
    }

    req.end()
  })
}

/**
 * Closes the http server
 *
 * @param {http.Server} server
 *
 * @return {Promise}
 */
function close (server) {
  return new Promise((resolve) => server.close(() => resolve()))
}

module.exports = { boot, reset, listen, request, close, ioc }
