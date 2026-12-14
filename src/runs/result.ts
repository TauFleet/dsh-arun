/**
 * A run's result, as dsh-arun packs it from what the agent left in its box,
 * here, on the host: once the run ended, what is at the places of its `out`
 * and `replace` files is got back from the box into a folder here, and packed
 * and checked as arun's backend helpers collect a result
 * (https://github.com/TauFleet/arun/blob/dev/docs/spec/backend.md).
 * @module @sleepymug/dsh-arun/runs/result
 */

import {mkdir} from 'node:fs/promises';
import {createReadStream, createWriteStream} from 'node:fs';
import {join, posix} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {Code, ConnectError} from '@connectrpc/connect';
import {
  checkOutputs,
  checkReport,
  type Envelope,
  kindAt,
  type Outcome,
  type Output,
} from '@sleepymug/arun';
import {decodeResult, packResult} from '@sleepymug/arun/wire-tar';
import {unpackTree} from '@sleepymug/fleet-protocol/pack';
import {FileType} from '@sleepymug/fleet-protocol/box';
import {messageOf} from '../util/error.ts';
import type {FleetBoxPort} from './ports.ts';
import {removeTree} from '../util/remove.ts';

/**
 * Keep the result of a run, which ended as `outcome` says, in `file`: for a
 * run that succeeded, what the agent left at the place of each `out` and
 * `replace` file, got back from the box into `scratch`, checked as arun's
 * backend helpers check it, failing the run when it does not fit the run's
 * files, or the box cannot give it; a run that failed gives back nothing.
 * @param box - gives the run's box, asked for only when a run succeeded.
 * @param files - each file of the run, with where its box has it.
 * @returns how the run ended, as its result has it.
 */
export async function packIn(
  box: () => Promise<FleetBoxPort>,
  outcome: Outcome,
  files: {[name: string]: Envelope['files'][string] & {place: string}},
  file: string,
  scratch: string,
): Promise<Outcome> {
  let ended: Outcome = outcome.ok ? {ok: true, text: outcome.text} : outcome;
  try {
    if (ended.ok) {
      try {
        const running = await box();
        const at: {[name: string]: string} = {};
        for (const [name, {mode, place}] of Object.entries(files)) {
          at[name] = join(scratch, place);
          if (mode !== 'in') await fetch(running, place, scratch);
        }
        await pipeline(
          Readable.from(collect(ended, files, at, scratch)),
          createWriteStream(file, {mode: 0o600}),
        );
        // As the caller's adaptor reads it, so a result that would not fit its
        // run is not kept.
        const {json, contents} = await decodeResult(createReadStream(file));
        checkReport(json, files);
        for await (const content of contents) {
          for await (const _ of content.entries) {
            // Read to the end, as the adaptor reads a result.
          }
        }
        return json.failure === undefined
          ? {ok: json.ok, text: json.text}
          : {ok: json.ok, text: json.text, failure: json.failure};
      } catch (error) {
        ended = {
          ok: false,
          text: outcome.text,
          failure: `could not get back what the run gave: ${inBox(messageOf(error), scratch)}`,
        };
      }
    }
    await pipeline(
      Readable.from(packResult({...ended, outputs: {}}, {})),
      createWriteStream(file, {mode: 0o600}),
    );
    return ended;
  } finally {
    await removeTree(scratch);
  }
}

/**
 * Get what is at `place` in the box into `scratch`, at the same path there: a
 * folder's contents, a file under its own name, nothing if nothing is there.
 */
async function fetch(
  box: FleetBoxPort,
  place: string,
  scratch: string,
): Promise<void> {
  const info = (await box.api.stat({path: place})).info;
  if (info === undefined) return;
  const into =
    info.type === FileType.DIRECTORY
      ? join(scratch, place)
      : join(scratch, posix.dirname(place));
  await mkdir(into, {recursive: true});
  try {
    await unpackTree(box.get(place), into, {
      what: `what the agent left at ${place}`,
    });
  } catch (error) {
    if (error instanceof ConnectError && error.code === Code.NotFound) return;
    throw error;
  }
}

/**
 * The result's archive of a run that ended as `outcome` says, as arun's
 * backend helpers collect it: if it succeeded, what is at each `out` and
 * `replace` file's place, `at`, checked; if that does not fit, a run that
 * failed, giving back nothing.
 */
function collect(
  outcome: Outcome,
  files: Envelope['files'],
  at: {[name: string]: string},
  scratch: string,
): AsyncIterable<Uint8Array> {
  let result = outcome;
  try {
    checkOutputs({files}, at);
  } catch (error) {
    result = {
      ok: false,
      text: outcome.text,
      failure: inBox(messageOf(error), scratch),
    };
  }
  const outputs: {[name: string]: Output} = {};
  const sources: {[name: string]: string} = {};
  if (result.ok) {
    for (const [name, {mode}] of Object.entries(files)) {
      if (mode === 'in') continue;
      sources[name] = at[name] as string;
      outputs[name] = {kind: kindAt(sources[name])};
    }
  }
  return packResult({...result, outputs}, sources);
}

/**
 * What a check here says, its paths the box's, as the agent knows them, not
 * where they were got back to.
 */
function inBox(text: string, scratch: string): string {
  return text.replaceAll(scratch, '');
}
