'use strict'

module.exports = {
  /*
  |-----------------------------------------------------------------
  | Extra Security Headers
  |-----------------------------------------------------------------
  |
  | Headers set on every response by the 'Adonis/Middleware/UpdateViewData'
  | global middleware (headers already set by the app are never overridden).
  |
  | @CHECK: Don't enable 'Clear-Site-Data' globally. Browsers wipe cookies
  | and storage on EVERY response that carries it (logging users out),
  | so only send it from a logout route.
  |
  */
  extraSecurityHeaders: {
    // 'Clear-Site-Data': '"cache", "cookies", "storage", "executionContexts"',
    'Referrer-Policy': 'origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
  },

  /*
  |-----------------------------------------------------------------
  | Minify HTML ?
  |-----------------------------------------------------------------
  |
  | Reserved for HTML minification of rendered views.
  |
  */
  minifyHTML: false,

  /*
  |-----------------------------------------------------------------
  | Chunked HTTP Response
  |-----------------------------------------------------------------
  |
  | App-level default for the 'stream' named middleware. When `true`,
  | streamed responses are always sent with `Transfer-Encoding: chunked`.
  |
  */
  chunkedResponse: false
}
