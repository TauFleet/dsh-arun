/**
 * A harness's fleet service, as dsh-arun serves it through fleet's gateway: the
 * harness's own spec, and its routes, each call served by the harness's runs as
 * the caller the gateway says reaches them (./callers.ts).
 * @module @sleepymug/dsh-arun/backend/serve
 */

import type {ServiceDefinition} from '@sleepymug/fleet';
import type {Caller, Harness, HarnessBackend} from '../harness.ts';
import {callerFrom} from './callers.ts';

/**
 * The service of `harness`, each call served by `backendFor` its caller, a
 * box's as `runOfBox` says whose run it is.
 */
export function serviceOf<H>(
  harness: Harness<H>,
  backendFor: (caller: Caller) => HarnessBackend<H>,
  runOfBox: (box: string) => string | undefined,
): ServiceDefinition {
  const {routes, ...spec} = harness.service;
  return {
    ...spec,
    routes: routes(context => backendFor(callerFrom(context, runOfBox))),
  };
}
