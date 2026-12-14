/**
 * start-model, as a dsh plugin that a harness's agent preset mounts: a run's
 * session starts on the model its harness names (`startModel`), in place of
 * dsh's default, as every other session starts on dsh's default. dsh's
 * session controller gives a session's request its own model, from the model
 * picked in its chat box, then the model of its last request, which its log
 * keeps, then dsh's default; this plugin takes the default's place alone,
 * before the session's first request, with no model picked yet, and leaves the
 * rest to the controller, so a person switches a run's session's model as any
 * other's. Its listeners are prepended, so they wrap the controller's, which
 * were registered first, as the agent was set up, before the preset was
 * mounted: the first request goes to the model, and the system prompt names
 * it, as the persona's `{{model}}`.
 * @module @sleepymug/dsh-arun/preset/model
 */

import type {Context} from '@deepseek-ai/cordis';
import {modelSelectionProjectionDefinition} from '@deepseek-ai/dsh-agent';
import type {Agent} from '@deepseek-ai/dsh-agent';
import type {} from '@deepseek-ai/dsh-api-session-controller';
import {ReasoningEffortId} from '@deepseek-ai/dsh-llm';
import type {LlmCallConfig} from '@deepseek-ai/dsh-llm';
import type {} from '@deepseek-ai/dsh-session-projection';
import type {} from '@deepseek-ai/dsh-system-prompt';
import type {} from '../services.ts';
import type {StartModel} from '../harness.ts';
import type {RunBoxes} from '../runs/ports.ts';

export const name = 'start-model';
export const inject: string[] = ['arunRuns', 'sessionProjections'];

/**
 * The request's config as `model` has it: its route and effort for a route, its
 * effort alone otherwise.
 */
export function requestFor(
  config: LlmCallConfig,
  model: StartModel,
): LlmCallConfig {
  const {route, reasoningEffort} = model;
  if (route === undefined) {
    return reasoningEffort === undefined
      ? config
      : {...config, reasoningEffort: ReasoningEffortId(reasoningEffort)};
  }
  // dsh's default's effort is none of this route's.
  const {reasoningEffort: _default, ...rest} = config;
  return {
    ...rest,
    provider: route.provider,
    model: route.model,
    ...(reasoningEffort === undefined
      ? {}
      : {reasoningEffort: ReasoningEffortId(reasoningEffort)}),
  };
}

export async function apply(ctx: Context): Promise<void> {
  // dsh's own fold of the model picked, as a unit of the preset's, whose
  // handle reads it: the registry's read by key is deprecated.
  const {wire: _wire, ...fold} = modelSelectionProjectionDefinition;
  const selection = await ctx.sessionProjections.register({
    ...fold,
    key: 'arunModelSelection',
  });
  const runs: RunBoxes = ctx.arunRuns;
  /** The model a session's harness starts it on, if it is a run's. */
  const modelOf = (agent: Agent): StartModel =>
    runs.harnessOf(agent.session.header.id)?.startModel?.() ?? {};
  // Where the controller would give dsh's default: no request made yet, and no
  // model picked in the session.
  const starts = (agent: Agent): boolean =>
    agent.session.requestHeader() === undefined &&
    selection.stateOf(agent.session).pending === null;
  ctx.on(
    'system-prompt/assemble',
    async (_assembly, {agent}, next) => {
      const assembly = await next();
      if (agent === undefined || !starts(agent)) return assembly;
      const {route} = modelOf(agent);
      if (route === undefined) return assembly;
      return {
        ...assembly,
        variables: {
          ...assembly.variables,
          provider: route.provider,
          model: route.model,
        },
      };
    },
    {prepend: true},
  );
  ctx.on(
    'agent/request',
    async ({agent}, next) => {
      const config = await next();
      return starts(agent) ? requestFor(config, modelOf(agent)) : config;
    },
    {prepend: true},
  );
}
