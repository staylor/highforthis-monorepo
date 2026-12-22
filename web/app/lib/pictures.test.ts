import { spawnSync } from 'node:child_process';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { makePicture } from './pictures.ts';

// The other files' pictures are made in the tests' own process
process.env.NODE_ENV = 'production';

const card = (side = 8) =>
  makePicture('card', `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"/>`);

/** The processes this one has started that still run */
const processes = () =>
  spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean);

describe('makePicture', () => {
  it('makes pictures in one process, and ends it when there are no more', async (t) => {
    const timers = t.useFakeTimers();
    const [png] = await Promise.all([card(), card(9)]);
    assert.equal(new TextDecoder().decode(png.subarray(1, 4)), 'PNG');
    const started = processes();
    assert.equal(started.length, 1);

    timers.advance(59_000);
    await card();
    timers.advance(59_000);
    assert.deepEqual(processes(), started);
    timers.advance(1_000);
    await t.waitFor(() => assert.deepEqual(processes(), []));
  });

  it("says why a picture can't be made, and goes on with the others", async () => {
    const resize = (length: number) =>
      makePicture('resize', new Uint8Array(length), false, { width: 8 }).catch(String);
    const [empty, broken, png] = await Promise.all([resize(0), resize(8), card()]);
    assert.match(String(empty), /empty/);
    assert.match(String(broken), /unsupported image format/);
    assert.ok(png.length > 0);
  });

  it('gives up the pictures of a process that breaks down, and starts another', async () => {
    await card();
    const [first] = processes();
    // One that can't be sent to the process isn't waited for when that ends
    await assert.rejects(makePicture('card', (() => {}) as never), /could not be cloned/);
    const lost = [card(4000), card(4001)].map((picture) => picture.catch(String));
    process.kill(Number(first), 'SIGKILL');
    for (const reason of await Promise.all(lost)) assert.match(String(reason), /process .* ended/);

    assert.ok((await card()).length > 0);
    assert.equal(processes().length, 1);
    assert.notEqual(processes()[0], first);
  });
});
