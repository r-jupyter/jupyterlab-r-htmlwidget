import { RenderQueue } from '../queue';

/** A promise to resolve by hand, as an answer from R or the page. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {};
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('RenderQueue', () => {
  it('runs tasks one after another, in order', async () => {
    const queue = new RenderQueue();
    const done: string[] = [];
    const files = deferred();

    queue.add(async () => {
      await files.promise;
      done.push('render');
    }, true);
    queue.add(async () => {
      done.push('custom');
    });

    await Promise.resolve();
    expect(done).toEqual([]);
    files.resolve();
    await queue.idle;
    expect(done).toEqual(['render', 'custom']);
  });

  it('drops the tasks a render replaces, and does not wait for them', async () => {
    const queue = new RenderQueue();
    const done: string[] = [];
    const oldFiles = deferred();

    queue.add(async current => {
      await oldFiles.promise;
      if (current()) {
        done.push('old render');
      }
    }, true);
    queue.add(async () => {
      done.push('old custom');
    });
    queue.add(async () => {
      done.push('new render');
    }, true);
    queue.add(async () => {
      done.push('new custom');
    });

    // The new render doesn't wait for the old one's files.
    await queue.idle;
    expect(done).toEqual(['new render', 'new custom']);

    // The old render's files come, after all: it stops there.
    oldFiles.resolve();
    await oldFiles.promise;
    await Promise.resolve();
    expect(done).toEqual(['new render', 'new custom']);
  });

  it('lets a running custom message know a render replaced it', async () => {
    const queue = new RenderQueue();
    const seen: boolean[] = [];
    const dependencies = deferred();
    const started = deferred();

    queue.add(async () => {}, true);
    queue.add(async current => {
      seen.push(current());
      started.resolve();
      await dependencies.promise;
      seen.push(current());
    });
    await started.promise;

    queue.add(async () => {}, true);
    dependencies.resolve();
    await queue.idle;
    await dependencies.promise;
    await Promise.resolve();
    expect(seen).toEqual([true, false]);
  });

  it('drops everything when cleared', async () => {
    const queue = new RenderQueue();
    const done: string[] = [];
    const files = deferred();

    queue.add(async () => {
      await files.promise;
    }, true);
    queue.add(async () => {
      done.push('custom');
    });
    queue.clear();
    queue.add(async () => {
      done.push('after');
    });

    files.resolve();
    await queue.idle;
    await files.promise;
    expect(done).toEqual(['after']);
  });

  it('goes on after a task fails', async () => {
    const queue = new RenderQueue();
    const done: string[] = [];
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});

    queue.add(async () => {
      throw new Error('broken');
    }, true);
    queue.add(async () => {
      done.push('custom');
    });
    await queue.idle;

    expect(done).toEqual(['custom']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
