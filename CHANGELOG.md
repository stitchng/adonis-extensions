<a name="0.0.12"></a>
# 0.0.12 (2026-12-16)

### Bug Fixes
- {Fix} `response.sendToStream()` was an arrow function, so `this` was never the response (it always threw)
- {Fix} `gzip` & `br` compression streams were swapped, and the body was compressed even when the client didn't accept the encoding
- {Fix} chunked responses were framed by hand on top of NodeJS's own chunked encoding (corrupting the body)
- {Fix} `multipart/x-mixed-replace` parts were missing their trailing CRLF and closing boundary; multipart now works without `chunked`
- {Fix} streamed strings, numbers & `Buffer`s crashed (`Buffer.from(null)`), objects were sent as `[object Object]` and unsupported charsets threw `Unknown encoding`
- {Fix} streams are now closed when the route handler resolves (or via `response.sendToStream(null)` / `response.endStream()`); errors before streaming fall back to the AdonisJS exception handler
- {Fix} removed the whitespace "keep-alive" chunk that corrupted JSON & multipart streams
- {Fix} `stream`, `cache.headers` & `paramsMatch` named middleware arguments are now trimmed (e.g. `'stream: chunked, multipart'`)
- {Fix} `cache.headers` crashed (AdonisJS calls function middleware without `this`) and ignored its default directives
- {Fix} `request.port()` returned the client's (remote) port; it now uses the `Host` header
- {Fix} `request.currentRoute()` didn't pass the hostname (domain routes never matched) and `isNamed()` patterns weren't anchored
- {Fix} `request.fingerprint()` hashed past the end of non-ASCII keys
- {Fix} `Route.paramsMatch()` stripped every `/` and the flags (e.g. `i`) from regexes and mutated the matchers object
- {Update} `RouteMisMatchException` now responds with `404` instead of `500`
- {Fix} validation rules: `hasLength`/`minLength`/`maxLength` threw a `TypeError` on numbers, `minValue`/`maxValue` truncated decimals, `keys` threw `Error`s (not messages) and didn't detect missing keys, `notRequiredWhen` did nothing
- {Fix} view helpers now HTML-escape all values (XSS), `toTextBox()` applies its `autocomplete` default, `toButton()` treats `disabled` as a boolean attribute and `end()` no longer mutates the array
- {Fix} `UpdateViewData` middleware now applies `extraSecurityHeaders` and works without a view; `Clear-Site-Data` was removed from the default config (it wipes cookies on every response)
- {Chore} added missing `node-req` dependency, removed unused `debug`, `destroy` & `on-finished` dependencies and the non-existent `main` entry
- {Chore} tests now run against the real AdonisJS v4.1 Request, Response, Route, Server, View & Validator
- {Fix} Fixed import error for `const EventListener = require('events')`

<a name="0.0.11"></a>
# 0.0.11 (2021-12-15)

### Features Added
- Added `response.transform()`
- Added `response.sendToStream()`

<a name="0.0.10"></a>
# 0.0.10 (2020-12-01)

### Bug Fixes
- {Update} Fixed incorrect behavior in `request.fingerprint()`
- {Chore} Removed module dependency `murmurhash-native@3.4.1`

<a name="0.0.9"></a>
# 0.0.9 (2019-07-22)

### Bug Fixes
- {Typo} Fixed incorrect behavior in `request.port()`

<a name="0.0.8"></a>
# 0.0.8 (2019-07-18)

### Bug Fixes
- Fixed logic error in `paramsMatch()` method for route params opened by [@isocroft](https://www.github.com/isocroft) for [Issue #6](https://github.com/stitchng/adonis-extensions/issues/6)

<a name="0.0.7"></a>
# 0.0.7 (2019-06-03)

### Bug Fixes
- Fixed logic error in `paramsMatch()` method for routes

### Features Added
- Added `request.fingerprint()` (wip)

<a name="0.0.6"></a>
# 0.0.6 (2019-06-01)

### Bug Fixes
- Fixed logic in `response.isEmpty()`

### Features Added
- Added `request.isMethodCacheable()`
- Added `request.referer()`
- Added `request.currentRoute().isNamed()`
- Added `RouteMisMatchException`
- Added _'cache.headers'_ Named Middleware

<a name="0.0.5"></a>
# 0.0.5 (2019-04-14)

### Bug Fixes
- Fixed logic error `toButton()`

### Features Added
- Added `request.origin()`

<a name="0.0.4"></a>
# 0.0.4 (2019-03-20)

### Bug Fixes
- Fixed `UpdateViewData.js` Middleware Syntax error

### Features Added
- Added View global `toButton()`

<a name="0.0.3"></a>
# 0.0.3 (2019-03-15)

### Bug Fixes
- None
