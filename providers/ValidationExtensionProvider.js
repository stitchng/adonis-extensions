'use strict'

const { ServiceProvider } = require('@adonisjs/fold')

const fromPairs = (pairs = []) => {
  const result = {}

  for (const pair of (pairs || [])) {
    result[pair[0]] = pair[1]
  }

  return result
}

/**
 * `required` rule should take care of empty values,
 * so all custom rules skip them.
 *
 * @param {Mixed} value
 *
 * @return {Boolean}
 */
const isEmptyValue = (value) => (value === undefined || value === null || value === '')

/**
 * Returns the length of strings, arrays & numbers (as digit count)
 * or `null` for values without a meaningful length.
 *
 * @HINT: never use the `in` operator here: `'length' in 5` throws a `TypeError`
 *
 * @param {Mixed} value
 *
 * @return {Number|null}
 */
const lengthOf = (value) => {
  if (typeof value === 'string' || Array.isArray(value)) {
    return value.length
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value).length
  }

  return null
}

const typeMatches = (value, type) => {
  switch (type) {
    case 'null':
      return value === null
    case 'array':
      return Array.isArray(value)
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    case 'any':
    case '*':
      return true
    default:
      /* eslint-disable-next-line valid-typeof */
      return typeof value === type
  }
}

const digitStringValidator = async (data, field, message, args, get) => {
  const value = get(data, field)

  if (isEmptyValue(value)) {
    return
  }

  if (!/^\d+$/.test(String(value))) {
    throw message
  }
}

const minValueValidator = async (data, field, message, args, get) => {
  const value = get(data, field)

  if (isEmptyValue(value)) {
    return
  }

  const numericValue = Number(value)

  if (Number.isNaN(numericValue) || numericValue < Number(args[0])) {
    throw message
  }
}

const maxValueValidator = async (data, field, message, args, get) => {
  const value = get(data, field)

  if (isEmptyValue(value)) {
    return
  }

  const numericValue = Number(value)

  if (Number.isNaN(numericValue) || numericValue > Number(args[0])) {
    throw message
  }
}

const hasLengthValidator = async (data, field, message, args, get) => {
  const value = get(data, field)
  const length = lengthOf(value)

  if (isEmptyValue(value) || length === null) {
    return
  }

  if (length !== Number(args[0])) {
    throw message
  }
}

const minLengthValidator = async (data, field, message, args, get) => {
  const value = get(data, field)
  const length = lengthOf(value)

  if (isEmptyValue(value) || length === null) {
    return
  }

  if (length < Number(args[0])) {
    throw message
  }
}

const maxLengthValidator = async (data, field, message, args, get) => {
  const value = get(data, field)
  const length = lengthOf(value)

  if (isEmptyValue(value) || length === null) {
    return
  }

  if (length > Number(args[0])) {
    throw message
  }
}

const belowValidator = async (data, field, message, args, get) => {
  const value = get(data, field)

  if (isEmptyValue(value) || Number.isNaN(Number(value))) {
    return
  }

  if (Number(value) >= Number(args[0])) {
    throw message
  }
}

/**
 * e.g. 'keys:name=string,age=number,tags=array'
 */
const keysValidator = async (data, field, message, args, get) => {
  let value = get(data, field)

  if (isEmptyValue(value)) {
    return
  }

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch (_) {
      throw message
    }
  }

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw message
  }

  const propsAndTypesMap = fromPairs(
    (args || []).map(propAndType => String(propAndType).trim().split('=').map((piece) => piece.trim()))
  )
  const props = Object.keys(propsAndTypesMap)
  const propsWithIssues = []

  for (const prop of props) {
    if (!Object.prototype.hasOwnProperty.call(value, prop)) {
      propsWithIssues.push(prop)
    }
  }

  for (const prop of Object.keys(value)) {
    if (!props.includes(prop) || !typeMatches(value[prop], propsAndTypesMap[prop])) {
      propsWithIssues.push(prop)
    }
  }

  if (propsWithIssues.length > 0) {
    /* @NOTE: indicative expects custom rules to throw the (string) message, not an `Error` */
    const failureMessage = `fields: (${String(propsWithIssues)}) are missing or have incorrect type in request payload data; ${message}`
    throw failureMessage
  }
}

/**
 * Field is required, except when `whenField` equals `expectedWhenValue`
 *
 * e.g. 'notRequiredWhen:payment_method,cash'
 */
const notRequiredWhenValidator = async (data, field, message, args, get) => {
  const [ whenField, expectedWhenValue ] = args
  const whenValue = get(data, whenField)

  if (!isEmptyValue(whenValue) && String(whenValue) === String(expectedWhenValue)) {
    return
  }

  if (isEmptyValue(get(data, field))) {
    throw message
  }
}

class ValidationExtensionProvider extends ServiceProvider {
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
    const Validator = this.app.use('Adonis/Addons/Validator')

    Validator.extend('digitString', digitStringValidator)
    Validator.extend('minValue', minValueValidator)
    Validator.extend('maxValue', maxValueValidator)
    Validator.extend('below', belowValidator)
    Validator.extend('keys', keysValidator)
    Validator.extend('hasLength', hasLengthValidator)
    Validator.extend('minLength', minLengthValidator)
    Validator.extend('maxLength', maxLengthValidator)
    Validator.extend('notRequiredWhen', notRequiredWhenValidator)
  }
}

module.exports = ValidationExtensionProvider
