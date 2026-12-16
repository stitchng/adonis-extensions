'use strict'

/*
 * adonis-extensions
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
*/

const test = require('japa')
const { ioc, reset } = require('./helpers/app.js')

const passes = async (data, rules) => {
  const validation = await ioc.use('Adonis/Addons/Validator').validateAll(data, rules)
  return !validation.fails()
}

const messagesFor = async (data, rules) => {
  const validation = await ioc.use('Adonis/Addons/Validator').validateAll(data, rules)
  return validation.messages() || []
}

test.group('AdonisJS [Validation] Extensions Provider Test(s)', (group) => {
  group.beforeEach(() => {
    reset()
  })

  test('digitString', async (assert) => {
    assert.isTrue(await passes({ pin: '0123' }, { pin: 'digitString' }))
    assert.isTrue(await passes({ pin: 123 }, { pin: 'digitString' }))
    assert.isTrue(await passes({}, { pin: 'digitString' }))
    assert.isFalse(await passes({ pin: '12a' }, { pin: 'digitString' }))
    assert.isFalse(await passes({ pin: '-12' }, { pin: 'digitString' }))
  })

  test('minValue & maxValue compare numbers (not truncated integers)', async (assert) => {
    assert.isTrue(await passes({ age: '18' }, { age: 'minValue:18' }))
    assert.isFalse(await passes({ age: 17.5 }, { age: 'minValue:18' }))
    assert.isFalse(await passes({ age: 'abc' }, { age: 'minValue:18' }))
    assert.isTrue(await passes({}, { age: 'minValue:18' }))

    assert.isTrue(await passes({ qty: 10 }, { qty: 'maxValue:10' }))
    assert.isFalse(await passes({ qty: 10.5 }, { qty: 'maxValue:10' }))
  })

  test('below', async (assert) => {
    assert.isTrue(await passes({ n: 4 }, { n: 'below:5' }))
    assert.isFalse(await passes({ n: 5 }, { n: 'below:5' }))
    assert.isTrue(await passes({}, { n: 'below:5' }))
  })

  test('hasLength, minLength & maxLength work for strings, arrays & numbers', async (assert) => {
    assert.isTrue(await passes({ code: 'abcd' }, { code: 'hasLength:4' }))
    assert.isFalse(await passes({ code: 'abc' }, { code: 'hasLength:4' }))
    assert.isTrue(await passes({ code: 1234 }, { code: 'hasLength:4' }))
    assert.isTrue(await passes({ tags: ['a', 'b'] }, { tags: 'hasLength:2' }))

    assert.isTrue(await passes({ name: 'abc' }, { name: 'minLength:3' }))
    assert.isFalse(await passes({ name: 'ab' }, { name: 'minLength:3' }))
    assert.isFalse(await passes({ phone: 12 }, { phone: 'minLength:3' }))

    assert.isTrue(await passes({ name: 'abc' }, { name: 'maxLength:3' }))
    assert.isFalse(await passes({ name: 'abcd' }, { name: 'maxLength:3' }))
    assert.isFalse(await passes({ phone: 12345 }, { phone: 'maxLength:3' }))

    /* @NOTE: values without a length are left to other rules (and must not throw a TypeError) */
    assert.isTrue(await passes({ flag: true }, { flag: 'minLength:3' }))
    assert.isTrue(await passes({}, { name: 'maxLength:3' }))
  })

  test('keys checks presence, unknown keys & types', async (assert) => {
    const rules = { profile: 'keys:name=string,age=number,tags=array,meta=object,spouse=null' }
    const valid = { name: 'Ada', age: 36, tags: ['math'], meta: {}, spouse: null }

    assert.isTrue(await passes({ profile: valid }, rules))
    assert.isTrue(await passes({ profile: JSON.stringify(valid) }, rules))
    assert.isTrue(await passes({}, rules))

    assert.isFalse(await passes({ profile: { ...valid, age: '36' } }, rules))
    assert.isFalse(await passes({ profile: { ...valid, extra: true } }, rules))
    assert.isFalse(await passes({ profile: { name: 'Ada' } }, rules))
    assert.isFalse(await passes({ profile: { ...valid, meta: [] } }, rules))
    assert.isFalse(await passes({ profile: '{not json' }, rules))
    assert.isFalse(await passes({ profile: [1, 2] }, rules))

    const [message] = await messagesFor({ profile: { ...valid, age: '36', extra: 1 } }, rules)
    assert.equal(message.field, 'profile')
    assert.equal(message.validation, 'keys')
    assert.match(message.message, /^fields: \(age,extra\) are missing or have incorrect type/)
  })

  test('notRequiredWhen', async (assert) => {
    const rules = { card_number: 'notRequiredWhen:payment_method,cash' }

    assert.isTrue(await passes({ payment_method: 'cash' }, rules))
    assert.isTrue(await passes({ payment_method: 'card', card_number: '4242' }, rules))
    assert.isFalse(await passes({ payment_method: 'card' }, rules))
    assert.isFalse(await passes({}, rules))
  })
})
