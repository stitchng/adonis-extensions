'use strict'

const { ServiceProvider } = require('@adonisjs/fold')

/**
 * Escapes text for safe use inside HTML text & (double-quoted) attributes
 *
 * @param {Mixed} value
 *
 * @return {String}
 */
const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

/**
 * Builds an (escaped) HTML attribute string from [name, value] pairs.
 * `undefined`, `null`, `false` & '' values are skipped and `true`
 * renders a boolean attribute (e.g. `disabled`)
 *
 * @param {Array} pairs
 *
 * @return {String}
 */
const toAttributes = (pairs) => pairs
  .filter(([, value]) => value !== undefined && value !== null && value !== false && value !== '')
  .map(([name, value]) => (value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`))
  .join('')

/**
 * @param {String} value
 *
 * @return {Boolean}
 */
const isAbsoluteUrl = (value) => /^(?:https?:)?\/\//i.test(String(value))

class ViewExtensionProvider extends ServiceProvider {
  /**
   * Register namespaces to the IoC container
   *
   * @method register
   *
   * @return {void}
   */
  register () {
    this.app.bind('Adonis/Middleware/UpdateViewData', (app) => {
      const UpdateViewDataMiddleware = require('../src/Middleware/UpdateViewData.js')
      const Config = app.use('Adonis/Src/Config')

      return new UpdateViewDataMiddleware(Config)
    })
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
    const View = this.app.use('Adonis/Src/View')

    const resolveAssetsUrl = function (context, source) {
      const assetsUrl = context.resolve('assetsUrl')
      return typeof assetsUrl === 'function' ? assetsUrl(source) : source
    }

    const resolveUrl = function (context, source, routeParams) {
      if (isAbsoluteUrl(source)) {
        return source
      }

      const route = context.resolve('route')
      const origin = context.resolve('origin') || ''
      const path = typeof route === 'function' ? route(source, routeParams) : source

      return isAbsoluteUrl(path) ? path : `${origin}${path}`
    }

    View.global('toImage', function (source, attributes = {}) {
      const { longdesc, name, id, alt, className } = attributes || {}

      return this.safe(`<img` + toAttributes([
        ['src', resolveAssetsUrl(this, source)],
        ['class', className],
        ['id', id],
        ['alt', alt],
        ['name', name],
        ['longdesc', longdesc]
      ]) + `>`)
    })

    View.global('toButton', function (buttonText, attributes = {}) {
      const { type, tabIndex, disabled, name, id, className } = attributes || {}

      return this.safe(`<button` + toAttributes([
        ['tabindex', tabIndex],
        ['class', className],
        ['id', id],
        ['type', type],
        ['name', name],
        /* @NOTE: `disabled` is a boolean attribute; `disabled="false"` would still disable the button */
        ['disabled', Boolean(disabled) && disabled !== 'false']
      ]) + '>' + escapeHtml(buttonText === undefined || buttonText === null ? '' : buttonText) + '</button>')
    })

    View.global('toFrame', function (source, attributes = {}) {
      const { frameborder, tabIndex, allowtransparency, sandbox, scrolling, name, id, className } = attributes || {}

      return this.safe(`<iframe` + toAttributes([
        ['src', resolveAssetsUrl(this, source)],
        ['tabindex', tabIndex],
        ['class', className],
        ['id', id],
        ['scrolling', scrolling],
        ['name', name],
        ['sandbox', sandbox],
        ['allowtransparency', allowtransparency],
        ['frameborder', frameborder]
      ]) + '></iframe>')
    })

    View.global('toComboBox', function (attributes = {}, options = []) {
      const { name, className, id } = attributes || {}
      const optionsHtml = (Array.isArray(options) ? options : []).map((option) => {
        return '<option' + toAttributes([
          ['value', option.value],
          ['selected', option.selected ? 'selected' : false]
        ]) + '>' + escapeHtml(option.text === undefined || option.text === null ? '' : option.text) + '</option>'
      }).join('\r\n')

      return this.safe(`<select` + toAttributes([
        ['id', id],
        ['class', className],
        ['name', name]
      ]) + `>${optionsHtml}</select>`)
    })

    View.global('toBigTextBox', function (attributes = {}, defaultValue = '') {
      const { minLength, cols, rows, placeholder, className, name, id, tabIndex } = attributes || {}

      return this.safe(`<textarea` + toAttributes([
        ['id', id],
        ['cols', cols],
        ['rows', rows],
        ['class', className],
        ['name', name],
        ['placeholder', placeholder],
        ['minlength', minLength],
        ['tabindex', tabIndex]
      ]) + `>` + escapeHtml(defaultValue === undefined || defaultValue === null ? '' : defaultValue) + `</textarea>`)
    })

    View.global('toTextBox', function (attributes = { autocomplete: 'off' }, defaultValue = '') {
      const { minLength, placeholder, autoComplete, autocomplete, className, name, id, type, tabIndex } = attributes || {}

      return this.safe(`<input` + toAttributes([
        ['id', id],
        ['class', className],
        ['name', name],
        ['type', type],
        ['placeholder', placeholder],
        ['minlength', minLength],
        ['value', defaultValue],
        ['tabindex', tabIndex],
        /* @NOTE: accept both `autoComplete` and the (default) `autocomplete` keys */
        ['autocomplete', autoComplete !== undefined ? autoComplete : autocomplete]
      ]) + `>`)
    })

    View.global('preRender', function (source, routeParams = {}) {
      return this.safe(`<link rel="prerender"` + toAttributes([['href', resolveUrl(this, source, routeParams)]]) + `>`)
    })

    View.global('dnsPrefetch', function (source, routeParams = {}) {
      return this.safe(`<link rel="dns-prefetch"` + toAttributes([['href', resolveUrl(this, source, routeParams)]]) + `>`)
    })

    View.global('favIcon', function (source) {
      return this.safe(`<link rel="shortcut icon"` + toAttributes([['href', resolveAssetsUrl(this, source)]]) + ` type="image/x-icon">`)
    })

    View.global('end', function (collection = []) {
      /* @NOTE: never mutate the collection passed in from the template */
      if (Array.isArray(collection) && collection.length > 0) {
        return collection[collection.length - 1]
      }

      /* @NOTE: edge prints `null`/`undefined` literally; '' renders nothing and is still falsy in `@if()` */
      return ''
    })
  }
}

module.exports = ViewExtensionProvider
