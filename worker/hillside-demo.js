import {apiError} from './http.js';

import {hillsideSnapshot} from '../dist/hillside-simulation.js';
export {hillsideIntervalMs,hillsideSnapshot} from '../dist/hillside-simulation.js';

export function hillsideDemo(request) {
  if (!['GET','HEAD'].includes(request.method)) {
    return apiError(405,'method_not_allowed','Only GET and HEAD are supported.',{Allow:'GET, HEAD'});
  }
  return Response.json(hillsideSnapshot());
}
