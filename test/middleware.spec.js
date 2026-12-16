'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc, reset, listen, request, close } = require('./helpers/app.js')
const { Config } = require('@adonisjs/sink')
const UpdateViewData = require('../src/Middleware/UpdateViewData.js')

test.group('AdonisJS Extensions [Middleware] Test(s)', (group) => {
  let server = null

  group.beforeEach(async () => {
    reset()
    server = await listen()
  })

  group.afterEach(async () => {
    await close(server)
  })

  test('UpdateViewData is bound in the IoC container', async (assert) => {
    assert.instanceOf(ioc.use('Adonis/Middleware/UpdateViewData'), UpdateViewData)
  })

  test('UpdateViewData shares origin & full_year with views and sets extra security headers', async (assert) => {
    ioc.use('Server').registerGlobal(['Adonis/Middleware/UpdateViewData'])
    ioc.use('Route').get('/page', ({ view, response }) => {
      response.header('Referrer-Policy', 'no-referrer')
      return view.renderString('{{ origin }}|{{ full_year }}')
    })

    ioc.use('Adonis/Src/Config').set('extension.extraSecurityHeaders', {
      'Referrer-Policy': 'origin-when-cross-origin',
      'X-Content-Type-Options': 'nosniff'
    })

    const { port } = server.address()
    const res = await request(server, { path: '/page', headers: { Host: `localhost:${port}` } })

    assert.equal(res.status, 200)
    assert.equal(res.body.toString().trim(), `http://localhost:${port}|${new Date().getFullYear()}`)
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
    /* @NOTE: headers set by the app win */
    assert.equal(res.headers['referrer-policy'], 'no-referrer')
  })

  test('UpdateViewData works when no view is bound to the context', async (assert) => {
    const middleware = new UpdateViewData(new Config())
    let called = false

    await middleware.handle({ request: {}, response: null, view: undefined }, async () => { called = true })

    assert.isTrue(called)
    assert.isFalse(middleware.minifyHtml)
    assert.deepEqual(middleware.extraSecurityHeaders, {})
  })

  test('cache.headers uses the route directives', async (assert) => {
    ioc.use('Route')
      .get('/asset', () => 'body')
      .middleware(['cache.headers:private,must-revalidate,max-age=6800'])

    const res = await request(server, { path: '/asset' })

    assert.equal(res.status, 200)
    assert.equal(res.headers['cache-control'], 'private, must-revalidate, max-age=6800')
  })

  test('cache.headers falls back to "no-store, max-age=0" without directives', async (assert) => {
    ioc.use('Route').get('/fresh', () => 'body').middleware('cache.headers')

    const res = await request(server, { path: '/fresh' })

    assert.equal(res.headers['cache-control'], 'no-store, max-age=0')
  })

  test('cache.headers skips non-cacheable requests with empty responses', async (assert) => {
    ioc.use('Route').post('/ping', ({ response }) => {
      response.status(204).send('')
    }).middleware('cache.headers:public,max-age=60')

    const res = await request(server, { method: 'POST', path: '/ping' })

    assert.equal(res.status, 204)
    assert.isUndefined(res.headers['cache-control'])
  })

  test('cache.headers still lets errors reach the exception handler', async (assert) => {
    ioc.use('Route').get('/oops', () => {
      throw new Error('oops')
    }).middleware('cache.headers')

    const res = await request(server, { path: '/oops' })

    assert.equal(res.status, 500)
    assert.include(res.body.toString(), 'oops')
  })
})
