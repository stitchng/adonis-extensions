'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const zlib = require('zlib')
const test = require('japa')
const { ioc, reset, listen, request, close } = require('./helpers/app.js')

const delay = (time) => new Promise((resolve) => setTimeout(resolve, time))

/**
 * Splits a `multipart/x-mixed-replace` body into its parts
 */
const parseMultipart = (body, boundary) => {
  const text = body.toString('utf8')
  assert_(text.endsWith(`--${boundary}--\r\n`), 'missing closing boundary')

  return text
    .slice(0, -(`--${boundary}--\r\n`.length))
    .split(`--${boundary}\r\n`)
    .filter(Boolean)
    .map((part) => {
      const [head, ...rest] = part.split('\r\n\r\n')
      const content = rest.join('\r\n\r\n')
      const headers = {}

      head.split('\r\n').forEach((line) => {
        const [name, ...value] = line.split(':')
        headers[name.trim().toLowerCase()] = value.join(':').trim()
      })

      return { headers, content: content.replace(/\r\n$/, '') }
    })
}

function assert_ (condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

test.group('AdonisJS [Response] Extensions Provider Test(s)', (group) => {
  let server = null

  group.beforeEach(async () => {
    reset()
    server = await listen()
  })

  group.afterEach(async () => {
    await close(server)
  })

  test('registers all response macros on the AdonisJS v4.1 Response', async (assert) => {
    const Response = ioc.use('Adonis/Src/Response')
    const methods = [
      'transform', 'sendToStream', 'endStream', 'cancelStream', 'isEmpty',
      'setHeaders', 'getStatus', 'validationFailed'
    ]

    methods.forEach((method) => assert.isFunction(Response.prototype[method], method))
  })

  test('validationFailed() sends a 422 JSON response', async (assert) => {
    ioc.use('Route').post('/signup', ({ response }) => {
      response.validationFailed([{ field: 'email', message: 'required' }])
    })

    const res = await request(server, { method: 'POST', path: '/signup' })

    assert.equal(res.status, 422)
    assert.deepEqual(JSON.parse(res.body.toString()), {
      status: 422,
      code: 'E_VALIDATE_FAILED',
      message: 'Validation Failed',
      errors: [{ field: 'email', message: 'required' }]
    })
  })

  test('setHeaders() sets many headers without overriding existing ones', async (assert) => {
    ioc.use('Route').get('/headers', ({ response }) => {
      response.header('X-Existing', 'keep')
      const result = response.setHeaders({ 'X-App-Recall-Count': '1', 'X-Existing': 'override' })
      const invalid = response.setHeaders('nope')
      response.send({ result, invalid, status: response.getStatus() })
    })

    const res = await request(server, { path: '/headers' })

    assert.equal(res.headers['x-app-recall-count'], '1')
    assert.equal(res.headers['x-existing'], 'keep')
    assert.deepEqual(JSON.parse(res.body.toString()), { result: true, invalid: false, status: 200 })
  })

  test('isEmpty() reports body-less status codes', async (assert) => {
    const Route = ioc.use('Route')
    Route.get('/status/:code', ({ response, params }) => {
      response.status(Number(params.code))
      response.header('X-Is-Empty', String(response.isEmpty()))
    })

    for (const [code, expected] of [[204, 'true'], [304, 'true'], [302, 'true'], [200, 'false'], [404, 'false']]) {
      const res = await request(server, { path: `/status/${code}` })
      assert.equal(res.headers['x-is-empty'], expected, `status ${code}`)
    }
  })

  test('transform() can only be called once & sendToStream() requires transform()', async (assert) => {
    assert.plan(2)

    ioc.use('Route').get('/twice', ({ response }) => {
      try {
        response.sendToStream('nope')
      } catch (error) {
        assert.match(error.message, /without calling `response.transform\(\)` first/)
      }

      response.transform('utf8')

      try {
        response.transform('utf8')
      } catch (error) {
        assert.match(error.message, /more than once/)
      }

      response.endStream()
    })

    await request(server, { path: '/twice' })
  })

  test('streams strings, numbers, buffers & objects (JSON clients get JSON)', async (assert) => {
    const Route = ioc.use('Route')
    Route.get('/text', ({ response }) => {
      response.sendToStream('hello ')
      response.sendToStream(42)
      response.sendToStream(Buffer.from(' buf '))
      response.sendToStream({ a: 1 })
    }).middleware(['stream'])

    Route.get('/json', ({ response }) => {
      response.sendToStream({ items: [1, 2] })
    }).middleware('stream')

    const text = await request(server, { path: '/text', headers: { Accept: 'text/plain' } })
    assert.equal(text.status, 200)
    assert.equal(text.body.toString(), 'hello 42 buf {"a":1}')
    assert.isUndefined(text.headers['content-length'])

    const json = await request(server, { path: '/json', headers: { Accept: 'application/json' } })
    assert.deepEqual(JSON.parse(json.body.toString()), { items: [1, 2] })
  })

  test('data is flushed to the client while the handler is still running', async (assert) => {
    const received = []
    let handlerFinishedAt = null

    ioc.use('Route').get('/live', async ({ response }) => {
      for (let count = 0; count < 3; count++) {
        response.sendToStream(`tick-${count};`)
        await delay(60)
      }
      handlerFinishedAt = Date.now()
    }).middleware(['stream:chunked'])

    const res = await request(server, {
      path: '/live',
      onChunk: (chunk) => received.push({ at: Date.now(), chunk: chunk.toString() })
    })

    assert.equal(res.body.toString(), 'tick-0;tick-1;tick-2;')
    assert.equal(res.headers['transfer-encoding'], 'chunked')
    assert.isAbove(received.length, 1)
    assert.isBelow(received[0].at, handlerFinishedAt)
    /* @NOTE: NodeJS frames the chunks; the payload must not contain hand-made chunk sizes */
    assert.notMatch(res.body.toString(), /^\d+\r\n/)
  })

  test('the chunkedResponse config enables chunked streams app-wide', async (assert) => {
    ioc.use('Adonis/Src/Config').set('extension.chunkedResponse', true)
    ioc.use('Route').get('/cfg', ({ response }) => {
      response.sendToStream('ok')
    }).middleware(['stream'])

    const res = await request(server, { path: '/cfg' })

    assert.equal(res.headers['transfer-encoding'], 'chunked')
    assert.equal(res.body.toString(), 'ok')
  })

  test('multipart/x-mixed-replace streams are correctly framed', async (assert) => {
    ioc.use('Route').get('/multipart', async ({ response }) => {
      response.sendToStream({ time: 1 }, 'application/json; charset=utf-8')
      await delay(10)
      response.sendToStream('plain')
      response.sendToStream(null)
      assert.isFalse(response.sendToStream('after EOF'))
    }).middleware(['stream: chunked, multipart'])

    const res = await request(server, { path: '/multipart', headers: { Accept: 'text/html' } })
    const contentType = res.headers['content-type']
    const [, boundary] = contentType.match(/^multipart\/x-mixed-replace; boundary="([a-f0-9]+)"$/)
    const parts = parseMultipart(res.body, boundary)

    assert.equal(res.headers['transfer-encoding'], 'chunked')
    assert.equal(res.headers['x-accel-buffering'], 'no')
    assert.equal(res.headers['cache-control'], 'no-cache, max-age=0, private')
    assert.lengthOf(parts, 2)
    assert.equal(parts[0].headers['content-type'], 'application/json; charset=utf-8')
    assert.equal(parts[0].headers['content-length'], '10')
    assert.deepEqual(JSON.parse(parts[0].content), { time: 1 })
    assert.equal(parts[1].headers['content-type'], 'text/plain; charset=utf-8')
    assert.equal(parts[1].content, 'plain')
  })

  test('gzip compression is applied only when the client accepts it', async (assert) => {
    const Config = ioc.use('Adonis/Src/Config')
    Config.set('app.http.compression.enabled', true)
    Config.set('app.http.compression.algo', 'gzip')

    ioc.use('Route').get('/gzip', ({ response }) => {
      response.sendToStream('a'.repeat(1000))
      response.sendToStream('b'.repeat(1000))
    }).middleware(['stream'])

    const compressed = await request(server, { path: '/gzip', headers: { 'Accept-Encoding': 'gzip, deflate' } })
    assert.equal(compressed.headers['content-encoding'], 'gzip')
    assert.include(compressed.headers['vary'], 'Accept-Encoding')
    assert.isBelow(compressed.body.length, 2000)
    assert.equal(zlib.gunzipSync(compressed.body).toString(), 'a'.repeat(1000) + 'b'.repeat(1000))

    const plain = await request(server, { path: '/gzip', headers: { 'Accept-Encoding': 'br' } })
    assert.isUndefined(plain.headers['content-encoding'])
    assert.include(plain.headers['vary'], 'Accept-Encoding')
    assert.equal(plain.body.toString(), 'a'.repeat(1000) + 'b'.repeat(1000))
  })

  test('brotli compression uses the brotli encoder', async (assert) => {
    const Config = ioc.use('Adonis/Src/Config')
    Config.set('app.http.compression.enabled', true)
    Config.set('app.http.compression.algo', 'br')

    ioc.use('Route').get('/br', ({ response }) => {
      response.sendToStream({ message: 'compressed with brotli' })
    }).middleware(['stream:chunked'])

    const res = await request(server, {
      path: '/br',
      headers: { 'Accept-Encoding': 'gzip, br', 'Accept': 'application/json' }
    })

    assert.equal(res.headers['content-encoding'], 'br')
    assert.deepEqual(JSON.parse(zlib.brotliDecompressSync(res.body).toString()), { message: 'compressed with brotli' })
  })

  test('the negotiated charset is used to encode streamed text', async (assert) => {
    ioc.use('Route').get('/charset', ({ response }) => {
      response.sendToStream('é')
    }).middleware(['stream'])

    const latin1 = await request(server, { path: '/charset', headers: { 'Accept-Charset': 'iso-8859-1' } })
    assert.deepEqual([...latin1.body], [0xe9])

    const utf8 = await request(server, { path: '/charset', headers: { 'Accept-Charset': 'utf-8;q=0.9, iso-8859-1;q=0.1' } })
    assert.deepEqual([...utf8.body], [0xc3, 0xa9])

    const fallback = await request(server, { path: '/charset', headers: { 'Accept-Charset': 'koi8-r' } })
    assert.deepEqual([...fallback.body], [0xc3, 0xa9])
  })

  test('errors thrown before anything is streamed get a normal AdonisJS error response', async (assert) => {
    ioc.use('Adonis/Src/Config').set('app.http.compression.enabled', true)

    ioc.use('Route').get('/boom', () => {
      const error = new Error('I am a teapot')
      error.status = 418
      throw error
    }).middleware(['stream: chunked, multipart'])

    const res = await request(server, { path: '/boom', headers: { 'Accept-Encoding': 'gzip' } })

    assert.equal(res.status, 418)
    assert.include(res.body.toString(), 'I am a teapot')
    assert.isUndefined(res.headers['content-encoding'])
    assert.isUndefined(res.headers['transfer-encoding'])
    assert.notInclude(String(res.headers['content-type']), 'multipart')
  })

  test('errors thrown mid-stream abort the response', async (assert) => {
    ioc.use('Route').get('/half', async ({ response }) => {
      response.sendToStream('partial')
      await delay(10)
      throw new Error('mid-stream failure')
    }).middleware(['stream:chunked'])

    const error = await request(server, { path: '/half' }).then(() => null, (error) => error)

    assert.isNotNull(error)
    assert.match(error.code || error.message, /ECONNRESET|aborted/)
  })

  test('transform() is a no-op once the response has been sent', async (assert) => {
    let streamResult = null
    let endResult = null

    ioc.use('Route').get('/sent', ({ response }) => {
      response.implicitEnd = false
      response.send('already sent')
      response.transform('utf8', { chunked: true })
      streamResult = response.sendToStream('late')
      endResult = response.endStream()
    })

    const res = await request(server, { path: '/sent' })

    assert.equal(res.body.toString(), 'already sent')
    assert.isFalse(streamResult)
    assert.isFalse(endResult)
  })
})
