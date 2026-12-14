/**
 * box-prompt, the system prompt of a run's session, in its box, as a dsh plugin
 * that a harness's agent preset mounts, so it shapes only the prompts of the
 * sessions that preset makes. It tells the model where it works: its box, and
 * that the box's README, which fleet's gateway writes, says what services the
 * box has and how to use them; how its run ends, and what its caller gets;
 * and, for each session, as its registry entry has it, the agent's working
 * directory and the run's files, each with what to do with it, its kind,
 * where the box has it and what the agent's description says it is.
 *
 * It leaves out the sections dsh writes for a person at the host, which are
 * false in a box, and dsh's identity, which the preset's persona says in its
 * place, and all of dsh's runtime context, the host's; gives bash a
 * description of what it does in a box, in place of dsh's, which is the
 * host's; and says once what write and edit each say, that a file is read
 * first. It leaves out the host's tools, which a session may have from
 * another bundle, since they work on the host: a run's session has its
 * preset's tools alone, which work in its box.
 * @module @sleepymug/dsh-arun/preset/prompt
 */

import type {Context} from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-agent';
import {RUN_CODE_NAME} from '@deepseek-ai/dsh-tools';
import type {
  AssembledSection,
  PromptAssembly,
} from '@deepseek-ai/dsh-system-prompt';
import {BOX_LAYOUT} from '@sleepymug/fleet-protocol/layout';
import type {} from '../services.ts';
import type {RunBoxes} from '../runs/ports.ts';
import type {RunEntry} from '../runs/registry.ts';

export const name = 'box-prompt';
export const inject: string[] = ['systemPrompt', 'arunRuns'];

export interface Config {
  /**
   * The section the run's own, its working directory and its files, follows;
   * `box:where` by default.
   */
  after?: string;
}

/** The section of where the model works and how its run ends, by its name. */
export const WHERE_SECTION = 'box:where';

/** The section of the run's working directory and files, by its name. */
export const RUN_SECTION = 'box:run';

/**
 * The sections about the host, by name, dsh's: the harness's identity, which
 * the persona says in its place, its checkout on the host, the web GUI at its
 * URL, the web UI's file cards and links, and `@` mentions as paths on it.
 */
export const HOST_SECTIONS: ReadonlySet<string> = new Set([
  'harness:identity',
  'harness:source',
  'app:web-surface',
  'ui:deliverable-file-references',
  'context:file-reference',
]);

/**
 * The runtime context dsh names a session's working directory with, the
 * host's, which suppressing runtime context keeps, as dsh requires it: the
 * preset's own, of the same name and empty, shadows it, so it says nothing.
 */
export const WORKING_DIRECTORY_CONTEXT = 'working-directory:current';

/**
 * Where the model works, how its run ends, and where the box's README is, and
 * when to read it, which follow the persona: what every box has, and what the
 * agent does every run, is the prompt's; what the box's services are, the
 * README's.
 */
export const WHERE: string =
  'You work in a container of your own, as root, with network access, which has Node.js and bash: the bash and file tools ' +
  'act on it.\n\n' +
  'No one answers you during the run, so finish the task on your own. When you stop, the run ends, and your last message is the text ' +
  'your caller gets: make it your answer, and say there if you could not do the task. Your caller gets that text and your out and ' +
  'replace files; anything else you write in the container is discarded.\n\n' +
  `${BOX_LAYOUT.readme} says what your container runs and has beside, what services it has, their commands, ` +
  'and how your programs use them.';

/**
 * What write and edit each say, once: their tools refuse to change a file the
 * model has not read.
 */
export const READ_FIRST: string =
  'Read an existing file before you overwrite it with write or change it with edit, unless you wrote or edited it ' +
  'since; prefer edit for targeted changes.';

/**
 * What bash does in a box, in place of dsh's description, which is the host's,
 * for the agent's working directory `cwd`.
 */
export function bashText(cwd: string): string {
  return (
    'Run a bash command (`bash -c`) in your container, and return its stdout and stderr. Each call runs in a fresh shell, ' +
    `in ${cwd} unless you pass \`workdir\`, so a \`cd\` lasts for its call alone. A command runs until it ends, so do not run ` +
    'one that waits for input or serves, or pass `timeoutMs`. Long output is truncated to its tail: write it to a file and read that ' +
    'instead. Before any delete or move, verify that the resolved absolute target path is the intended one; never run it against a ' +
    'computed path you have not checked. An unset variable expands to an empty string, so guard variables in such paths with `${VAR:?}`.'
  );
}

/** What bash's `timeoutMs` does in a box. */
export const BASH_TIMEOUT =
  'Kill the command after this many milliseconds; without it, the command runs until it ends.';

/**
 * The run's working directory, and its files, each with what to do with it,
 * its kind, its place and what it is.
 */
export function runText({cwd, files}: Pick<RunEntry, 'cwd' | 'files'>): string {
  const where = `Your working directory is ${cwd}.`;
  const all = Object.entries(files);
  if (all.length === 0) return where;
  const kinds = {file: 'a file', dir: 'a directory'};
  const does = {
    in: 'to read, at',
    out: 'to leave at',
    replace: 'to change, at',
  };
  const has = (test: (file: RunEntry['files'][string]) => boolean): boolean =>
    all.some(([, file]) => test(file));
  const rules = [
    ...(has(file => file.mode !== 'in')
      ? [
          'The run fails unless each out and replace path holds what its line says when you stop.',
        ]
      : []),
    ...(has(file => file.mode !== 'in' && file.kind !== 'file')
      ? [
          "A directory you leave replaces your caller's whole: what you remove from it is removed there too.",
        ]
      : []),
  ];
  return [
    where,
    '',
    'Your files:',
    '',
    ...all.map(
      ([name, {mode, kind, place, description}]) =>
        `- \`${name}\`, ${kind === undefined ? 'a file or directory' : kinds[kind]} ${does[mode]} ${place}${description === undefined ? '' : `: ${description}`}`,
    ),
    ...(rules.length === 0 ? [] : ['', rules.join(' ')]),
  ].join('\n');
}

/**
 * The prompt of a session, as dsh assembled it, as it is in a box; for a run's
 * session, as its entry has the run, its own section after `after`.
 */
export function boxed(
  assembly: PromptAssembly,
  entry: Pick<RunEntry, 'cwd' | 'files'> | undefined,
  after: string = WHERE_SECTION,
): PromptAssembly {
  const added: AssembledSection[] =
    entry === undefined
      ? []
      : [
          // The descriptions are the agent's author's, not prompt variables.
          {name: RUN_SECTION, text: runText(entry), interpolate: false},
        ];
  const merged =
    assembly.sections.some(section => section.name === 'tool:write') &&
    assembly.sections.some(section => section.name === 'tool:edit');
  const sections = assembly.sections
    .filter(
      section =>
        !HOST_SECTIONS.has(section.name) &&
        !(merged && section.name === 'tool:edit'),
    )
    .map(section =>
      merged && section.name === 'tool:write'
        ? {...section, text: READ_FIRST}
        : section,
    );
  const at = sections.findIndex(section => section.name === after) + 1;
  return {
    ...assembly,
    sections: [...sections.slice(0, at), ...added, ...sections.slice(at)],
    tools: assembly.tools.map(tool =>
      tool.name === 'bash' && entry !== undefined
        ? bash(tool, entry.cwd)
        : tool,
    ),
  };
}

/** bash, described as it is in a box. */
function bash(
  tool: PromptAssembly['tools'][number],
  cwd: string,
): PromptAssembly['tools'][number] {
  const properties = (tool.parameters.properties ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const {timeoutMs} = properties;
  return {
    ...tool,
    description: bashText(cwd),
    parameters: {
      ...tool.parameters,
      properties:
        timeoutMs === undefined
          ? properties
          : {
              ...properties,
              timeoutMs: {...timeoutMs, description: BASH_TIMEOUT},
            },
    },
  };
}

export function apply(ctx: Context, config: Config): void {
  const after = config?.after ?? WHERE_SECTION;
  ctx.systemPrompt.section({
    name: WHERE_SECTION,
    order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1,
    text: WHERE,
  });
  // dsh's runtime contexts are the host's: none reaches a run's session, which
  // the persona and its sections tell where it is.
  ctx.systemPrompt.suppressRuntimeContext();
  ctx.systemPrompt.context({
    name: WORKING_DIRECTORY_CONTEXT,
    order: ctx.systemPrompt.getContextOrder('WORKING_DIRECTORY'),
    required: true,
    text: '',
  });
  const runs: RunBoxes = ctx.arunRuns;
  // Prepended, so it sees the assembly once every other listener has had it.
  ctx.on(
    'system-prompt/assemble',
    async (_assembly, {agent}, next) => {
      const assembly = await next();
      const sessionId = agent?.session.header.id;
      if (sessionId === undefined || !runs.isRun(sessionId)) {
        return boxed(assembly, undefined, after);
      }
      return boxed(assembly, await runs.entry(sessionId), after);
    },
    {prepend: true},
  );
  // Hidden from every agent of the preset, so from each run's session, as each
  // is registered: dsh mounts the preset as it starts, maybe before another
  // bundle registers its tool.
  ctx.inject(['tools'], inner => {
    const hidden = new Set<string>();
    const hide = (): void => {
      const names = inner.tools
        .schemas()
        .map(({name}) => name)
        .filter(name => name !== RUN_CODE_NAME && !hidden.has(name));
      if (names.length === 0) return;
      for (const name of names) {
        hidden.add(name);
      }
      inner.tools.restrict({deny: names});
    };
    inner.on('tools/change', hide);
    hide();
  });
}
