import type { IManifestDependency } from '../protocol';
import type { FetchFiles, IFileRequest } from '../files';

const encode = (text: string): ArrayBuffer =>
  new TextEncoder().encode(text).buffer as ArrayBuffer;

const decode = (bytes?: ArrayBuffer): string =>
  bytes ? new TextDecoder().decode(bytes) : '';

/** files.ts keeps state, the server's answers and a cache: fresh each test. */
function load(makeRequest: jest.Mock): typeof import('../files') {
  jest.resetModules();
  jest.doMock('@jupyterlab/services', () => ({
    ServerConnection: {
      makeSettings: () => ({ baseUrl: 'http://localhost:8888/lab-base/' }),
      makeRequest
    }
  }));
  return jest.requireActual('../files');
}

const notFound = () => jest.fn().mockResolvedValue({ status: 404, ok: false });

function dependency(
  overrides: Partial<IManifestDependency> = {}
): IManifestDependency {
  return {
    name: 'fake',
    version: '1.0.0',
    directory: '/library/fake/lib',
    all_files: true,
    scripts: [{ path: 'lib/fake.js', hash: 'sha256:js', size: 10 }],
    stylesheets: [{ path: 'css/fake.css', hash: 'sha256:css', size: 20 }],
    attachments: [],
    head: null,
    ...overrides
  };
}

/** R's side of `files`: the dependency's directory, as a map. */
function kernel(directory: Record<string, string>) {
  const requests: IFileRequest[][] = [];
  const fetchFiles: FetchFiles = async files => {
    requests.push(files);
    const buffers: ArrayBuffer[] = [];
    return {
      files: files.map(f => {
        if (!(f.path in directory)) {
          return { ...f, error: 'not-found' };
        }
        buffers.push(encode(directory[f.path]));
        return { ...f, buffer: buffers.length - 1 };
      }),
      buffers
    };
  };
  return { fetchFiles, requests };
}

describe('resolvePath', () => {
  const { resolvePath } = load(notFound());

  it('resolves relative to the file, within the directory', () => {
    expect(resolvePath('css/fake.css', 'images/a.png')).toBe(
      'css/images/a.png'
    );
    expect(resolvePath('css/fake.css', '../images/a.png')).toBe('images/a.png');
    expect(resolvePath('css/fake.css', './a.png?v=1#x')).toBe('css/a.png');
    expect(resolvePath('fake.css', 'a.png')).toBe('a.png');
  });

  it('leaves out what is not a file of the directory', () => {
    expect(resolvePath('css/fake.css', '../../secret')).toBeNull();
    expect(resolvePath('css/fake.css', 'https://cdn.example/a.png')).toBeNull();
    expect(resolvePath('css/fake.css', 'data:image/png;base64,AA')).toBeNull();
    expect(resolvePath('css/fake.css', '/a.png')).toBeNull();
    expect(resolvePath('css/fake.css', '#marker')).toBeNull();
  });
});

describe('CSS', () => {
  const { cssReferences, rewriteCss } = load(notFound());
  const css =
    '.a { background: url(images/a.png); }\n' +
    '.b { background: url("../fonts/b.woff2") format("woff2"); }\n' +
    ".c { mask: url('icons.svg#dot'); }\n" +
    '.d { background: url(data:image/png;base64,AA); }';

  it('finds the files a stylesheet refers to', () => {
    expect(cssReferences(css, 'css/x.css')).toEqual([
      'css/images/a.png',
      'fonts/b.woff2',
      'css/icons.svg'
    ]);
  });

  it('makes them data URIs, and keeps fragments', () => {
    const bytes = new Map([
      ['css/images/a.png', encode('png')],
      ['css/icons.svg', encode('<svg/>')]
    ]);
    const rewritten = rewriteCss(css, 'css/x.css', bytes);
    expect(rewritten).toContain(`url("data:image/png;base64,${btoa('png')}")`);
    expect(rewritten).toContain(
      `url("data:image/svg+xml;base64,${btoa('<svg/>')}#dot")`
    );
    // Files it doesn't have stay as they were.
    expect(rewritten).toContain('url("../fonts/b.woff2")');
    expect(rewritten).toContain('url(data:image/png;base64,AA)');
  });
});

describe('through the Jupyter server', () => {
  it('registers the directory and loads from its URL', async () => {
    const makeRequest = jest.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ url: '/lab-base/r-htmlwidget/files/token/' })
    });
    const { prepareDependencies } = load(makeRequest);
    const { fetchFiles, requests } = kernel({});

    const external = { path: 'x.js', url: 'https://cdn.example/x.js' };
    const [prepared] = await prepareDependencies(
      [
        dependency({
          scripts: [
            { path: 'lib/fake file.js', hash: 'sha256:js', size: 10 },
            external
          ]
        })
      ],
      fetchFiles
    );

    expect(prepared.scripts).toEqual([
      {
        url: 'http://localhost:8888/lab-base/r-htmlwidget/files/token/lib/fake%20file.js',
        cors: true,
        attributes: undefined
      },
      { url: 'https://cdn.example/x.js', cors: false, attributes: undefined }
    ]);
    expect(requests).toEqual([]);

    const [url, init] = makeRequest.mock.calls[0];
    expect(url).toBe('http://localhost:8888/lab-base/r-htmlwidget/directories');
    expect(JSON.parse(init.body)).toEqual({
      directory: '/library/fake/lib',
      all_files: true,
      files: [
        { path: 'lib/fake file.js', hash: 'sha256:js', size: 10 },
        { path: 'css/fake.css', hash: 'sha256:css', size: 20 }
      ]
    });

    // A directory is registered once, for all the views of the page.
    await prepareDependencies(
      [
        dependency({
          scripts: [
            { path: 'lib/fake file.js', hash: 'sha256:js', size: 10 },
            external
          ]
        })
      ],
      fetchFiles
    );
    expect(makeRequest).toHaveBeenCalledTimes(1);
  });
});

describe('over the comm', () => {
  const directory = {
    'lib/fake.js': 'window.fake = 1;',
    'css/fake.css': '.m { background: url(../images/marker.png); }',
    'images/marker.png': 'png'
  };

  it('is used when the server has no extension, and asks it once', async () => {
    const makeRequest = notFound();
    const { prepareDependencies } = load(makeRequest);
    const { fetchFiles, requests } = kernel(directory);

    const [prepared] = await prepareDependencies([dependency()], fetchFiles);

    expect(decode(prepared.scripts[0].bytes)).toBe('window.fake = 1;');
    expect(prepared.stylesheets[0].text).toBe(
      `.m { background: url("data:image/png;base64,${btoa('png')}"); }`
    );
    // The declared files, then those the stylesheets refer to.
    expect(requests.map(r => r.map(f => f.path))).toEqual([
      ['lib/fake.js', 'css/fake.css'],
      ['images/marker.png']
    ]);
    expect(requests[0][0]).toEqual({
      dependency: 'fake',
      version: '1.0.0',
      path: 'lib/fake.js'
    });

    await prepareDependencies(
      [dependency({ name: 'other', directory: '/library/other' })],
      fetchFiles
    );
    expect(makeRequest).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask for files outside all_files", async () => {
    const { prepareDependencies } = load(notFound());
    const { fetchFiles, requests } = kernel(directory);

    await prepareDependencies([dependency({ all_files: false })], fetchFiles);
    expect(requests.map(r => r.map(f => f.path))).toEqual([
      ['lib/fake.js', 'css/fake.css']
    ]);
  });

  it('loads a file once per page, by its hash', async () => {
    const { prepareDependencies } = load(notFound());
    const { fetchFiles, requests } = kernel(directory);

    await prepareDependencies([dependency()], fetchFiles);
    await prepareDependencies([dependency()], fetchFiles);
    // The second time, only the stylesheet's image, which has no hash.
    expect(requests.map(r => r.map(f => f.path))).toEqual([
      ['lib/fake.js', 'css/fake.css'],
      ['images/marker.png'],
      ['images/marker.png']
    ]);
  });

  it('gives attachments data URIs', async () => {
    const { prepareDependencies } = load(notFound());
    const { fetchFiles } = kernel(directory);

    const [prepared] = await prepareDependencies(
      [
        dependency({
          attachments: [
            { key: '1', path: 'images/marker.png', hash: 'sha256:png' }
          ]
        })
      ],
      fetchFiles
    );
    expect(prepared.attachments).toEqual([
      { key: '1', url: `data:image/png;base64,${btoa('png')}` }
    ]);
  });
});
