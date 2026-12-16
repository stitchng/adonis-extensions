'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc, reset, listen, request, close } = require('./helpers/app.js')

const json = (res) => JSON.parse(res.body.toString('utf8'))

test.group('AdonisJS [Request] Extensions Provider Test(s)', (group) => {
  let server = null

  group.beforeEach(async () => {
    reset()
    server = await listen()
  })

  group.afterEach(async () => {
    await close(server)
  })

  test('registers all request macros & getters on the AdonisJS v4.1 Request', async (assert) => {
    const Request = ioc.use('Adonis/Src/Request')
    const methods = [
      'currentRoute', 'port', 'origin', 'hasJsonBody', 'expectsJsonBody', 'hasHeader',
      'userAgent', 'fingerprint', 'isMethodCacheable', 'referer'
    ]

    methods.forEach((method) => assert.isFunction(Request.prototype[method], method))
    assert.isTrue(Request.hasGetter('currentTime'))
  })

  test('header based helpers', async (assert) => {
    ioc.use('Route').post('/headers', ({ request }) => ({
      hasJsonBody: request.hasJsonBody(),
      expectsJsonBody: request.expectsJsonBody(),
      userAgent: request.userAgent(),
      referer: request.referer(),
      hasXFoo: request.hasHeader('X-Foo'),
      hasXBar: request.hasHeader('X-Bar'),
      isMethodCacheable: request.isMethodCacheable(),
      currentTime: request.currentTime
    }))

    const before = Date.now()
    const res = await request(server, {
      method: 'POST',
      path: '/headers',
      body: { a: 1 },
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'japa/2.0',
        'Referer': 'https://example.com/from',
        'X-Foo': 'bar'
      }
    })
    const body = json(res)

    assert.equal(res.status, 200)
    assert.isTrue(body.hasJsonBody)
    assert.isTrue(body.expectsJsonBody)
    assert.equal(body.userAgent, 'japa/2.0')
    assert.equal(body.referer, 'https://example.com/from')
    assert.isTrue(body.hasXFoo)
    assert.isFalse(body.hasXBar)
    assert.isFalse(body.isMethodCacheable)
    assert.isAtLeast(body.currentTime, before)
  })

  test('isMethodCacheable() is true for GET & HEAD requests', async (assert) => {
    let headResult = null
    ioc.use('Route').get('/cacheable', ({ request }) => {
      headResult = request.isMethodCacheable()
      return { cacheable: request.isMethodCacheable() }
    })

    const res = await request(server, { path: '/cacheable' })
    assert.isTrue(json(res).cacheable)

    await request(server, { method: 'HEAD', path: '/cacheable' })
    assert.isTrue(headResult)
  })

  test('port() & origin() use the Host header port (not the remote socket port)', async (assert) => {
    ioc.use('Route').get('/origin', ({ request }) => ({ port: request.port(), origin: request.origin() }))

    const { port } = server.address()

    let res = await request(server, { path: '/origin', headers: { Host: `127.0.0.1:${port}` } })
    assert.deepEqual(json(res), { port: String(port), origin: `http://127.0.0.1:${port}` })

    res = await request(server, { path: '/origin', headers: { Host: 'example.com' } })
    assert.deepEqual(json(res), { port: '', origin: 'http://example.com' })

    res = await request(server, { path: '/origin', headers: { Host: 'example.com:80' } })
    assert.deepEqual(json(res), { port: '', origin: 'http://example.com' })
  })

  test('currentRoute() returns the matched route & isNamed() supports anchored wildcards', async (assert) => {
    ioc.use('Route').get('/insights/stats/:category', ({ request }) => {
      const current = request.currentRoute()

      return {
        name: current.name,
        route: current.route,
        verbs: current.verbs,
        exact: current.isNamed('analytics.stats'),
        wildcard: current.isNamed('foo', 'analytics.*'),
        partial: current.isNamed('stats'),
        prefix: current.isNamed('analytics'),
        suffix: current.isNamed('*.stats')
      }
    }).as('analytics.stats')

    const res = await request(server, { path: '/insights/stats/sales?x=1' })
    const body = json(res)

    assert.equal(body.name, 'analytics.stats')
    assert.equal(body.route, '/insights/stats/:category')
    assert.include(body.verbs, 'GET')
    assert.isTrue(body.exact)
    assert.isTrue(body.wildcard)
    assert.isFalse(body.partial)
    assert.isFalse(body.prefix)
    assert.isTrue(body.suffix)
  })

  test('currentRoute() matches domain-bound routes', async (assert) => {
    ioc.use('Route').get('/posts', ({ request }) => ({ name: request.currentRoute().name }))
      .domain('blog.example.com')
      .as('blog.posts')

    const res = await request(server, { path: '/posts', headers: { Host: 'blog.example.com' } })

    assert.equal(res.status, 200)
    assert.equal(json(res).name, 'blog.posts')
  })

  test('currentRoute() returns an empty route when nothing matches', async (assert) => {
    const Request = ioc.use('Adonis/Src/Request')
    const Config = ioc.use('Adonis/Src/Config')
    const req = { method: 'GET', url: '/nowhere', headers: { host: 'localhost' }, socket: {} }
    const current = new Request(req, {}, Config).currentRoute()

    assert.isNull(current.route)
    assert.deepEqual(current.verbs, [])
    assert.isFalse(current.isNamed('*'))
  })

  test('fingerprint() is stable for identical requests and changes with the payload', async (assert) => {
    ioc.use('Route').get('/fp', ({ request }) => ({ fingerprint: request.fingerprint() })).as('fp')

    const first = json(await request(server, { path: '/fp?q=one' })).fingerprint
    const second = json(await request(server, { path: '/fp?q=one' })).fingerprint
    const third = json(await request(server, { path: '/fp?q=two' })).fingerprint
    const unicode = json(await request(server, { path: `/fp?q=${encodeURIComponent('ñandú — 東京')}` })).fingerprint

    assert.match(first, /^[a-f0-9]{1,8}$/)
    assert.equal(first, second)
    assert.notEqual(first, third)
    assert.match(unicode, /^[a-f0-9]{1,8}$/)
    assert.notEqual(unicode, first)
  })
})
