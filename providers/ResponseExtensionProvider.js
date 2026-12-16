'use strict'

const zlib = require('zlib')
const crypto = require('crypto')
const { PassThrough } = require('stream')
const nodeReq = require('node-req')
const safeStringify = require('safe-json-stringify')
const { ServiceProvider } = require('@adonisjs/fold')

const SUPPORTED_COMPRESSION_ALGOS = ['gzip', 'br']

/* @NOTE: charsets this package can encode with NodeJS `Buffer`s (in order of preference) */
const SUPPORTED_CHARSETS = ['utf-8', 'iso-8859-1', 'us-ascii', 'utf-16le']

/**
 * Maps an HTTP charset name onto a NodeJS `Buffer` encoding.
 * Unknown charsets fallback to 'utf8'.
 *
 * @param {String} charset
 *
 * @return {String}
 */
function toBufferEncoding (charset) {
  const name = String(charset || '').trim().toLowerCase()

  switch (name) {
    case 'iso-8859-1':
    case 'latin1':
    case 'binary':
      return 'latin1'
    case 'us-ascii':
    case 'ascii':
      return 'ascii'
    case 'utf-16le':
    case 'utf16le':
    case 'ucs-2':
    case 'ucs2':
      return 'utf16le'
    default:
      return 'utf8'
  }
}

/**
 * Turns a value passed to `response.sendToStream()` into a `Buffer`
 *
 * @param {Mixed} body
 * @param {Boolean} isJson
 * @param {String} encoding
 *
 * @return {Buffer}
 */
function toPayload (body, isJson, encoding) {
  if (Buffer.isBuffer(body)) {
    return body
  }

  let data = null

  if (body !== null && typeof body === 'object') {
    data = safeStringify(body)
  } else if (isJson) {
    data = safeStringify(body)
  } else {
    data = String(body)
  }

  return Buffer.from(data === undefined ? '' : data, encoding)
}

/**
 * Setup 'Content-Type: multipart/x-mixed-replace'
 * response headers and HTTP compression transforms
 * for response.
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
async function streamResponseBodyMiddleware ({ request, response }, next, args = []) {
  /* @NOTE: AdonisJS doesn't trim named middleware args (e.g. 'stream: chunked, multipart') */
  const options = (Array.isArray(args) ? args : [])
    .map((arg) => String(arg).trim().toLowerCase())
  const chunkedResponse = Boolean(response.Config.get('extension.chunkedResponse', false))
  const charset = nodeReq.charset(request.request, SUPPORTED_CHARSETS) || 'utf-8'

  if (!response.willTransform) {
    response.transform(charset, {
      chunked: options.includes('chunked') || chunkedResponse,
      multipart: options.includes('multipart')
    })
  }

  try {
    await next()
  } catch (error) {
    const headersSent = response.headersSent

    /* @NOTE: undo the streaming setup, so the AdonisJS exception handler can respond (if it still can) */
    response.cancelStream()

    if (headersSent) {
      /* @NOTE: the response is already on the wire; abort it so the client knows it is incomplete */
      response.response.destroy()
    }

    /* @HINT: rethrow so the exception handler still reports the error (it won't write to a sent response) */
    throw error
  }

  /* @NOTE: the route handler is done, so close the stream (no-op if already closed) */
  response.endStream()
}

class ResponseExtensionProvider extends ServiceProvider {
  /**
   * Kept for backwards compatibility.
   *
   * @method streamResponseBodyMiddleware
   */
  streamResponseBodyMiddleware (ctx, next, args) {
    return streamResponseBodyMiddleware(ctx, next, args)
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
    const Response = this.app.use('Adonis/Src/Response')
    const Server = this.app.use('Adonis/Src/Server')

    Server.registerNamed({ 'stream': streamResponseBodyMiddleware })

    Response.macro('validationFailed', function (errorMessages) {
      this.status(422).json({
        status: 422,
        code: 'E_VALIDATE_FAILED',
        message: 'Validation Failed',
        errors: errorMessages
      })

      return this
    })

    Response.macro('transform', function (encoding = 'utf8', { chunked = false, multipart = false } = {}) {
      if (this.willTransform) {
        throw new Error('[adonisjs-extensions]: Cannot call `response.transform()` more than once')
      }

      this.willTransform = true
      this.__hasSentResponse = false
      this.__streamEnded = false
      this.__multipartBlocks = 0

      if (!this.isPending) {
        this.__hasSentResponse = true
        this._canStream = false
        return this
      }

      const Config = this.Config
      const compressionIsEnabled = Boolean(Config.get('app.http.compression.enabled', false))
      const compressionAlgo = String(Config.get('app.http.compression.algo', 'gzip')).toLowerCase()
      const canCompress = compressionIsEnabled && SUPPORTED_COMPRESSION_ALGOS.includes(compressionAlgo)

      /* @HINT: only compress when the client says it can decode the chosen algorithm */
      const shouldCompress = canCompress && nodeReq.encoding(this.request, [compressionAlgo]) === compressionAlgo

      this.__encoding = toBufferEncoding(encoding)
      this.__chunked = Boolean(chunked)
      this.__multipart = Boolean(multipart)
      this.__stream = new PassThrough()
      this._canStream = true

      if (multipart) {
        this.multiPartBoundary = crypto.randomBytes(16).toString('hex')
        this.safeHeader('X-Accel-Buffering', 'no')
        this.safeHeader('Cache-Control', 'no-cache, max-age=0, private')
        this.safeHeader('Pragma', 'no-cache')
        this.safeHeader('Age', '0')
        this.header('Content-Type', `multipart/x-mixed-replace; boundary="${this.multiPartBoundary}"`)
      }

      if (canCompress) {
        this.vary('Accept-Encoding')
      }

      if (shouldCompress) {
        this.header('Content-Encoding', compressionAlgo)
      }

      /* @NOTE: the body length is unknown up-front, so never send a stale `Content-Length` */
      this.removeHeader('Content-Length')

      if (this.__chunked) {
        /* @HINT: NodeJS does the actual chunk framing once this header is set; never frame chunks by hand */
        this.header('Transfer-Encoding', 'chunked')
      }

      /* @NOTE: stop AdonisJS from ending the response when the request cycle completes */
      this.implicitEnd = false

      /* @HINT: flush on every write so each chunk reaches the client right away (live streaming) */
      const compressor = !shouldCompress
        ? null
        : compressionAlgo === 'gzip'
          ? zlib.createGzip({ level: zlib.constants.Z_BEST_SPEED, flush: zlib.constants.Z_SYNC_FLUSH })
          : zlib.createBrotliCompress({
            flush: zlib.constants.BROTLI_OPERATION_FLUSH,
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MIN_QUALITY }
          })

      this.__compressor = compressor
      this.__tail = compressor ? this.__stream.pipe(compressor) : this.__stream
      this.__tail.pipe(this.response)

      const onStreamError = (error) => {
        if (this.__streamCancelled) {
          return
        }

        this.__streamEnded = true
        this._canStream = false

        if (!this.response.headersSent) {
          this.response.statusCode = 500
          this.response.end()
        } else {
          this.response.destroy(error)
        }
      }

      this.__stream.on('error', onStreamError)

      if (compressor) {
        compressor.on('error', onStreamError)
      }

      /* @NOTE: release the streams once the response is done with (or the client went away) */
      this.response.once('close', () => {
        this.__streamEnded = true
        this._canStream = false

        if (this.__stream && !this.__stream.destroyed) {
          this.__stream.destroy()
        }

        if (compressor && !compressor.destroyed) {
          compressor.destroy()
        }
      })

      return this
    })

    Response.macro('sendToStream', function (body, multiPartContentType = 'text/plain; charset=utf-8') {
      if (!this.willTransform) {
        throw new Error(
          '[adonisjs-extensions]: Cannot call `response.sendToStream()` without calling `response.transform()` first'
        )
      }

      if (this.__hasSentResponse || !this._canStream || this.__streamEnded) {
        return false
      }

      /* @NOTE: `null` is the EOF sentinel */
      if (body === null) {
        return this.endStream()
      }

      const accept = String(this.adonisRequest.header('Accept', '*/*') || '*/*')
      const isJson = accept.includes('application/json') || accept.includes('application/graphql')
      const payload = toPayload(body, isJson, this.__encoding)

      if (this.__multipart) {
        this.__stream.write(Buffer.concat([
          Buffer.from(
            `--${this.multiPartBoundary}\r\n` +
            `Content-Type: ${multiPartContentType}\r\n` +
            `Content-Length: ${payload.length}\r\n\r\n`,
            'ascii'
          ),
          payload,
          Buffer.from('\r\n', 'ascii')
        ]))
        this.__multipartBlocks++
      } else {
        this.__stream.write(payload)
      }

      return true
    })

    Response.macro('endStream', function () {
      if (!this.willTransform || this.__hasSentResponse || this.__streamEnded || !this.__stream) {
        return false
      }

      this.__streamEnded = true

      if (this.__multipart && this.__multipartBlocks > 0) {
        this.__stream.end(Buffer.from(`--${this.multiPartBoundary}--\r\n`, 'ascii'))
      } else {
        this.__stream.end()
      }

      return true
    })

    Response.macro('cancelStream', function () {
      if (!this.willTransform || this.__hasSentResponse || !this.__stream) {
        return false
      }

      this.__streamCancelled = true
      this.__streamEnded = true
      this._canStream = false
      this.implicitEnd = true

      this.__tail.unpipe(this.response)

      if (!this.response.headersSent) {
        /* @NOTE: undo the streaming setup so a normal (lazy) AdonisJS response can be sent */
        ;['Content-Encoding', 'Transfer-Encoding', 'X-Accel-Buffering'].forEach((name) => this.removeHeader(name))

        if (this.__multipart) {
          ;['Content-Type', 'Cache-Control', 'Pragma', 'Age'].forEach((name) => this.removeHeader(name))
        }
      }

      this.__stream.destroy()

      if (this.__compressor) {
        this.__compressor.destroy()
      }

      return true
    })

    Response.macro('setHeaders', function (headers = {}) {
      if (!(headers instanceof Object) || this.response.headersSent) {
        return false
      }

      for (const header in headers) {
        if (Object.prototype.hasOwnProperty.call(headers, header)) {
          this.safeHeader(header, headers[header])
        }
      }

      return true
    })

    Response.macro('getStatus', function () {
      return this.response.statusCode
    })

    Response.macro('isEmpty', function () {
      switch (this.response.statusCode) {
        case 100: // Continue [HTTP]
        case 101: // Switching Protocols [HTTP]
        case 102: // Processing [HTTP]
        case 204: // No Content [HTTP]
        case 205: // Reset Content [HTTP]
        case 301: // Redirect [HTTP]
        case 302: // Moved Temporarily Redirect [HTTP]
        case 303: // See-Other Redirect [HTTP]
        case 304: // Not Modified [HTTP]
          return true

        default:
          return false
      }
    })
  }
}

ResponseExtensionProvider.streamResponseBodyMiddleware = streamResponseBodyMiddleware

module.exports = ResponseExtensionProvider
