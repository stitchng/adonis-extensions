'use strict'

const { HttpException } = require('@adonisjs/generic-exceptions')

/* @NOTE: a route param failing its matcher means the route doesn't exist for that URL (404), not a server error */
class RouteMisMatchException extends HttpException {
  constructor (message) {
    super(message, 404, 'E_ROUTE_MISMATCH')
  }
}

module.exports = RouteMisMatchException
