/**
 * Remove a folder and what it holds, as `rm -rf` does as its owner: a folder
 * with no write or search permission of its owner's, as a run's files may
 * bring, as a requirements folder made read-only does, is made writable
 * first, since removing what is in it needs it.
 * @module @sleepymug/dsh-arun/util/remove
 */

import {chmod, lstat, readdir, rm} from 'node:fs/promises';
import {join} from 'node:path';

/** Remove `path`, whatever it holds; nothing there is nothing to do. */
export async function removeTree(path: string): Promise<void> {
  try {
    await rm(path, {recursive: true, force: true});
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'EACCES' && code !== 'EPERM') throw error;
    await writable(path);
    await rm(path, {recursive: true, force: true});
  }
}

/** Give the owner write and search permission on each folder under `path`. */
async function writable(path: string): Promise<void> {
  const info = await lstat(path).catch(() => undefined);
  if (info === undefined || !info.isDirectory()) return;
  await chmod(path, info.mode | 0o700);
  for (const name of await readdir(path)) {
    await writable(join(path, name));
  }
}
