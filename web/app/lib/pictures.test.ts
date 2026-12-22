import { ChildProcess, spawnSync } from 'node:child_process';

import * as assert from 'remix/assert';
import { afterEach, beforeEach, describe, it } from 'remix/test';

import { makePicture } from './pictures.ts';

const card = (side = 8) =>
  makePicture('card', `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"/>`);

/** The processes this one has started that still run */
const processes = () =>
  spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean);

describe('makePicture', () => {
  let previousEnv: string | undefined;

  beforeEach(() => {
    previousEnv = process.env.NODE_ENV;
    // The other files' pictures are made in the tests' own process
    process.env.NODE_ENV = 'production';
  });

  afterEach(() => {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  });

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

  it('still ends an idle process after an unsendable picture fails', async (t) => {
    const timers = t.useFakeTimers();
    await card();
    assert.equal(processes().length, 1);

    await assert.rejects(makePicture('card', (() => {}) as never), /could not be cloned/);
    timers.advance(60_000);
    await t.waitFor(() => assert.deepEqual(processes(), []));
  });

  it('does not crash when an idle process exits before its idle timer fires', async (t) => {
    const timers = t.useFakeTimers();
    await card();
    const [first] = processes();
    process.kill(Number(first), 'SIGKILL');
    await t.waitFor(() => assert.deepEqual(processes(), []));

    // Would throw ERR_IPC_DISCONNECTED if the dead child's idle timer was left armed
    timers.advance(60_000);
    assert.ok((await card()).length > 0);
    assert.equal(processes().length, 1);
    assert.notEqual(processes()[0], first);
    timers.advance(60_000);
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

  it('rejects an unfinished picture even when another process starts before the first exits', async (t) => {
    await card();
    // Hold one request so there's no reply before the channel closes.
    let disconnect!: () => void;
    const ref = ChildProcess.prototype.ref;
    const references = t.mock.method(ChildProcess.prototype, 'ref');
    references.mock.mockImplementationOnce(function (this: ChildProcess) {
      ref.call(this);
      t.mock.method(this, 'send', () => true);
      disconnect = () => this.disconnect();
    });
    let failure = '';
    void card().catch((error) => {
      failure = String(error);
    });
    disconnect();
    const next = card();

    await t.waitFor(() => assert.match(failure, /process .* ended/));
    assert.ok((await next).length > 0);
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
