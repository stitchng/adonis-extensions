'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc, reset } = require('./helpers/app.js')

const render = (template, data = {}) => ioc.use('Adonis/Src/View').renderString(template, data).trim()

test.group('AdonisJS [View] Extensions Provider Test(s)', (group) => {
  group.beforeEach(() => {
    reset()
  })

  test('registers all view globals with edge', async (assert) => {
    const globals = ioc.use('Adonis/Src/View').engine._globals

    ;['toImage', 'toButton', 'toFrame', 'toComboBox', 'toBigTextBox', 'toTextBox', 'preRender', 'dnsPrefetch', 'favIcon', 'end']
      .forEach((name) => assert.isFunction(globals[name], name))
  })

  test('toButton()', async (assert) => {
    assert.equal(
      render(`{{ toButton('Send', { className: 'btn-primary btn', id: 'submit', type: 'submit', tabIndex: 0 }) }}`),
      '<button tabindex="0" class="btn-primary btn" id="submit" type="submit">Send</button>'
    )
    assert.equal(render(`{{ toButton('Go', { disabled: true }) }}`), '<button disabled>Go</button>')
    assert.equal(render(`{{ toButton('Go', { disabled: false }) }}`), '<button>Go</button>')
    assert.equal(render(`{{ toButton('Go', { disabled: 'false' }) }}`), '<button>Go</button>')
  })

  test('toImage(), toFrame() & favIcon() resolve asset urls', async (assert) => {
    assert.equal(
      render(`{{ toImage('images/category-one.jpg', { alt: 'ahoy everyone' }) }}`),
      '<img src="/images/category-one.jpg" alt="ahoy everyone">'
    )
    assert.equal(
      render(`{{ toFrame('https://www.example.com', { scrolling: 'no' }) }}`),
      '<iframe src="https://www.example.com" scrolling="no"></iframe>'
    )
    assert.equal(
      render(`{{ favIcon('images/favicon.ico') }}`),
      '<link rel="shortcut icon" href="/images/favicon.ico" type="image/x-icon">'
    )
  })

  test('form helpers', async (assert) => {
    assert.equal(
      render(`{{ toBigTextBox({ name: 'tagline', className: 'form-box' }, 'Just Say Hi!') }}`),
      '<textarea class="form-box" name="tagline">Just Say Hi!</textarea>'
    )
    assert.equal(
      render(`{{ toTextBox({ type: 'text', name: 'description', placeholder: 'Enter Text...', className: 'border form-input' }, 'Always opened') }}`),
      '<input class="border form-input" name="description" type="text" placeholder="Enter Text..." value="Always opened">'
    )
    assert.equal(render(`{{ toTextBox() }}`), '<input autocomplete="off">')
    assert.equal(render(`{{ toTextBox({ autoComplete: 'email' }) }}`), '<input autocomplete="email">')
    assert.equal(
      render(`{{ toComboBox({ name: 'greetings' }, [{ text: 'Hello', value: 'hello' }, { text: 'World', value: 'world', selected: true }]) }}`),
      '<select name="greetings"><option value="hello">Hello</option>\r\n<option value="world" selected="selected">World</option></select>'
    )
  })

  test('escapes user supplied values (no XSS through safe output)', async (assert) => {
    const evil = '"><script>alert(1)</script>'
    const data = { evil }

    assert.notInclude(render(`{{ toButton(evil, { id: evil }) }}`, data), '<script>')
    assert.notInclude(render(`{{ toTextBox({ name: 'q' }, evil) }}`, data), '<script>')
    assert.notInclude(render(`{{ toBigTextBox({}, evil) }}`, data), '<script>')
    assert.notInclude(render(`{{ toComboBox({}, [{ text: evil, value: evil }]) }}`, data), '<script>')
    assert.notInclude(render(`{{ toImage('a.png', { alt: evil }) }}`, data), '<script>')
    assert.equal(
      render(`{{ toTextBox({ name: 'q' }, evil) }}`, data),
      '<input name="q" value="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">'
    )
  })

  test('preRender() & dnsPrefetch() build urls from routes & the shared origin', async (assert) => {
    ioc.use('Route').get('/users/:id', () => 'ok').as('users.show')

    assert.equal(
      render(`{{ preRender('users.show', { id: 1 }) }}`, { origin: 'https://app.test' }),
      '<link rel="prerender" href="https://app.test/users/1">'
    )
    assert.equal(
      render(`{{ dnsPrefetch('https://fonts.googleapis.com') }}`),
      '<link rel="dns-prefetch" href="https://fonts.googleapis.com">'
    )
    assert.equal(
      render(`{{ dnsPrefetch('//cdn.example.com') }}`),
      '<link rel="dns-prefetch" href="//cdn.example.com">'
    )
  })

  test('end() returns the last item without mutating the collection', async (assert) => {
    const items = [1, 2, 3]

    assert.equal(render(`{{ end(items) }}|{{ items.length }}`, { items }), '3|3')
    assert.deepEqual(items, [1, 2, 3])
    assert.equal(render(`{{ end([]) }}`), '')
  })
})
