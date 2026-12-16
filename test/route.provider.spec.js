'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc, reset, listen, request, close } = require('./helpers/app.js')
const RouteExtensionProvider = require('../providers/RouteExtensionProvider.js')
const RouteMisMatchException = require('../src/Exceptions/RouteMisMatchException.js')

test.group('AdonisJS [Route] Extensions Provider Test(s)', (group) => {
  let server = null

  group.beforeEach(async () => {
    reset()
    server = await listen()
  })

  group.afterEach(async () => {
    await close(server)
  })

  test('registers the paramsMatch() route macro', async (assert) => {
    assert.isFunction(ioc.use('Route').Route.prototype.paramsMatch)
  })

  test('lets matching params through and rejects others with a 404', async (assert) => {
    ioc.use('Route')
      .get('/insights/stats/:category', ({ params }) => ({ category: params.category }))
      .as('analytics.stats')
      .paramsMatch({ category: /^([a-f0-9]{19})$/ })

    const ok = await request(server, { path: '/insights/stats/0123456789abcdef012' })
    assert.equal(ok.status, 200)
    assert.deepEqual(JSON.parse(ok.body.toString()), { category: '0123456789abcdef012' })

    const bad = await request(server, { path: '/insights/stats/not-a-hash', headers: { Accept: 'application/json' } })
    assert.equal(bad.status, 404)
    assert.include(bad.body.toString(), 'E_ROUTE_MISMATCH')
  })

  test('keeps regex flags & regexes containing slashes, commas, colons and pipes', async (assert) => {
    const Route = ioc.use('Route')

    Route.get('/code/:code', () => 'ok').paramsMatch({ code: /^abc$/i })
    Route.get('/pair/:pair', () => 'ok').paramsMatch({ pair: /^(?:a|b){1,3}:\d+$/ })
    Route.get('/slash/:value', () => 'ok').paramsMatch({ value: /^[^/]+-x$/ })

    assert.equal((await request(server, { path: '/code/ABC' })).status, 200)
    assert.equal((await request(server, { path: '/code/abcd' })).status, 404)
    assert.equal((await request(server, { path: '/pair/ab:12' })).status, 200)
    assert.equal((await request(server, { path: '/pair/abba:12' })).status, 404)
    assert.equal((await request(server, { path: '/slash/hello-x' })).status, 200)
    assert.equal((await request(server, { path: '/slash/hello-y' })).status, 404)
  })

  test('skips optional params that are absent', async (assert) => {
    ioc.use('Route')
      .get('/users/:id?', ({ params }) => ({ id: params.id || null }))
      .paramsMatch({ id: /^\d+$/ })

    assert.equal((await request(server, { path: '/users' })).status, 200)
    assert.equal((await request(server, { path: '/users/12' })).status, 200)
    assert.equal((await request(server, { path: '/users/abc' })).status, 404)
  })

  test('validates matchers & never mutates the object passed in', async (assert) => {
    const Route = ioc.use('Route')
    const matchers = { id: /^\d+$/g }

    Route.get('/items/:id', () => 'ok').paramsMatch(matchers)
    assert.instanceOf(matchers.id, RegExp)

    assert.throws(
      () => Route.get('/broken/:id', () => 'ok').paramsMatch({ id: '^\\d+$' }),
      /"id" route parameter doesn't have a valid matcher/
    )

    /* @NOTE: the 'g' flag must not make consecutive requests flip between pass & fail */
    assert.equal((await request(server, { path: '/items/1' })).status, 200)
    assert.equal((await request(server, { path: '/items/1' })).status, 200)
  })

  test('the middleware still understands matchers serialized by older versions', async (assert) => {
    const legacy = encodeURIComponent(JSON.stringify({ id: '^\\d+$' }))
    let called = false

    await RouteExtensionProvider.paramsMatchMiddleware({ params: { id: '42' } }, async () => { called = true }, [legacy])
    assert.isTrue(called)

    try {
      await RouteExtensionProvider.paramsMatchMiddleware({ params: { id: 'x' } }, async () => {}, [legacy])
      assert.fail('should have thrown')
    } catch (error) {
      assert.instanceOf(error, RouteMisMatchException)
      assert.equal(error.status, 404)
      assert.equal(error.code, 'E_ROUTE_MISMATCH')
    }
  })
})
