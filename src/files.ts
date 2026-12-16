/**
 * Loading the files of a widget's dependencies, for its page (PROTOCOL.md,
 * "Loading files").
 *
 * - Through the Jupyter server: where it can read the kernel's files, the
 *   server extension of this package serves each dependency's directory
 *   under a URL with a token. The page loads from there, and every URL
 *   relative to a file resolves, as on any web server.
 * - Over the comm: elsewhere, as in JupyterLite, R sends the files' bytes.
 *   Stylesheets have their `url()` rewritten to data URIs of the files they
 *   refer to; files that scripts load themselves don't load.
 */

import { URLExt } from '@jupyterlab/coreutils';
import { ServerConnection } from '@jupyterlab/services';

import type { IFrameDependency, IFrameFile } from './frame';
import type {
  IFileAnswer,
  IManifestDependency,
  IManifestFile
} from './protocol';

/** A request for a file of a dependency, over the comm. */
export interface IFileRequest {
  dependency: string;
  version: string;
  path: string;
}

/** What a request over the comm gives: the answers and their buffers. */
export interface IFilesAnswer {
  files: IFileAnswer[];
  buffers: ArrayBuffer[];
}

export type FetchFiles = (files: IFileRequest[]) => Promise<IFilesAnswer>;

/** Files of the page, kept by hash: a file loads once per page. */
const fileCache = new Map<string, ArrayBuffer>();

/** The URLs of registered directories, by their registration. */
const registrations = new Map<string, Promise<string | null>>();

/** Whether the server extension answered, once: without it, don't ask. */
let serverAvailable = true;

/** The files of a dependency, as the page loads them. */
export async function prepareDependencies(
  dependencies: IManifestDependency[],
  fetchFiles: FetchFiles
): Promise<IFrameDependency[]> {
  const prepared: IFrameDependency[] = [];
  for (const dependency of dependencies) {
    prepared.push(await prepareDependency(dependency, fetchFiles));
  }
  return prepared;
}

async function prepareDependency(
  dependency: IManifestDependency,
  fetchFiles: FetchFiles
): Promise<IFrameDependency> {
  const base = dependency.directory ? await register(dependency) : null;
  if (base || !dependency.directory) {
    const file = (f: IManifestFile): IFrameFile => ({
      url: f.url ?? `${base}${encodePath(f.path)}`,
      cors: !f.url,
      attributes: f.attributes
    });
    return {
      name: dependency.name,
      version: dependency.version,
      scripts: dependency.scripts.map(file),
      stylesheets: dependency.stylesheets.map(file),
      attachments: dependency.attachments.map(f => ({
        ...file(f),
        key: f.key
      })),
      head: dependency.head
    };
  }
  return overComm(dependency, fetchFiles);
}

/** The files of a dependency's manifest that the server checks. */
function manifestFiles(dependency: IManifestDependency): IManifestFile[] {
  return [
    ...dependency.scripts,
    ...dependency.stylesheets,
    ...dependency.attachments
  ].filter(f => f.hash !== undefined);
}

/** Register a dependency's directory with the server: its URL, or null. */
function register(dependency: IManifestDependency): Promise<string | null> {
  if (!serverAvailable) {
    return Promise.resolve(null);
  }
  const files = manifestFiles(dependency).map(f => ({
    path: f.path,
    hash: f.hash,
    size: f.size
  }));
  if (!files.length) {
    return Promise.resolve(null);
  }
  const body = JSON.stringify({
    directory: dependency.directory,
    all_files: dependency.all_files,
    files
  });

  let registration = registrations.get(body);
  if (!registration) {
    registration = requestRegistration(body);
    registrations.set(body, registration);
  }
  return registration;
}

async function requestRegistration(body: string): Promise<string | null> {
  const settings = ServerConnection.makeSettings();
  const url = URLExt.join(settings.baseUrl, 'r-htmlwidget', 'directories');
  try {
    const response = await ServerConnection.makeRequest(
      url,
      { method: 'POST', body },
      settings
    );
    if (response.status === 404) {
      // No server extension: the files come over the comm.
      serverAvailable = false;
      return null;
    }
    if (!response.ok) {
      // As a server on another machine than the kernel.
      return null;
    }
    const { url: path } = (await response.json()) as { url: string };
    // Absolute: the page is a srcdoc, in its own origin.
    return new URL(path, settings.baseUrl).href;
  } catch (error) {
    console.warn('htmlwidget: registering a directory failed', error);
    return null;
  }
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

/** A dependency's files over the comm. */
async function overComm(
  dependency: IManifestDependency,
  fetchFiles: FetchFiles
): Promise<IFrameDependency> {
  const request = (path: string): IFileRequest => ({
    dependency: dependency.name,
    version: dependency.version,
    path
  });

  // The declared files, but those the page has, by hash.
  const declared = [
    ...dependency.scripts,
    ...dependency.stylesheets,
    ...dependency.attachments
  ];
  const bytes = new Map<string, ArrayBuffer>();
  for (const file of declared) {
    const cached = file.hash ? fileCache.get(file.hash) : undefined;
    if (cached) {
      bytes.set(file.path, cached);
    }
  }
  await fetchInto(
    declared
      .filter(f => !f.url && !bytes.has(f.path))
      .map(f => request(f.path)),
    fetchFiles,
    bytes
  );
  // By the manifest's hash: R checked it when it made the manifest.
  for (const file of declared) {
    const content = bytes.get(file.path);
    if (file.hash && content) {
      fileCache.set(file.hash, content);
    }
  }

  // The files that stylesheets refer to, which a dependency with all_files
  // has in its directory.
  const referenced = new Set<string>();
  for (const file of dependency.stylesheets) {
    const content = bytes.get(file.path);
    if (content) {
      for (const ref of cssReferences(decode(content), file.path)) {
        if (!bytes.has(ref)) {
          referenced.add(ref);
        }
      }
    }
  }
  if (dependency.all_files && referenced.size) {
    await fetchInto([...referenced].map(request), fetchFiles, bytes);
  }

  const asFile = (f: IManifestFile): IFrameFile =>
    f.url
      ? { url: f.url, attributes: f.attributes }
      : { bytes: bytes.get(f.path), attributes: f.attributes };

  return {
    name: dependency.name,
    version: dependency.version,
    scripts: dependency.scripts.map(asFile),
    stylesheets: dependency.stylesheets.map(f => {
      const content = bytes.get(f.path);
      return f.url || !content
        ? { url: f.url, attributes: f.attributes }
        : { text: rewriteCss(decode(content), f.path, bytes) };
    }),
    attachments: dependency.attachments.map(f => {
      const content = bytes.get(f.path);
      return {
        key: f.key,
        url: f.url ?? (content ? dataUri(content, f.path) : undefined)
      };
    }),
    head: dependency.head
  };
}

async function fetchInto(
  requests: IFileRequest[],
  fetchFiles: FetchFiles,
  bytes: Map<string, ArrayBuffer>
): Promise<void> {
  if (!requests.length) {
    return;
  }
  const answer = await fetchFiles(requests);
  for (const file of answer.files) {
    if (file.error || file.buffer === undefined) {
      continue;
    }
    const content = answer.buffers[file.buffer];
    if (content) {
      bytes.set(file.path, content);
    }
  }
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** The paths, in the dependency's directory, that a stylesheet refers to. */
export function cssReferences(css: string, stylesheet: string): string[] {
  const paths: string[] = [];
  const pattern = new RegExp(CSS_URL.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(css)) !== null) {
    const path = resolvePath(stylesheet, match[2]);
    if (path) {
      paths.push(path);
    }
  }
  return paths;
}

/** A stylesheet, with its `url()` as data URIs of the files it refers to. */
export function rewriteCss(
  css: string,
  stylesheet: string,
  bytes: Map<string, ArrayBuffer>
): string {
  return css.replace(CSS_URL, (whole, _quote, ref: string) => {
    const path = resolvePath(stylesheet, ref);
    const content = path ? bytes.get(path) : undefined;
    if (!path || !content) {
      return whole;
    }
    const fragment = ref.includes('#') ? ref.slice(ref.indexOf('#')) : '';
    return `url("${dataUri(content, path)}${fragment}")`;
  });
}

/**
 * The path that a URL in a file refers to, relative to the dependency's
 * directory, or null for an absolute URL, a data URI, a fragment, or one
 * that leaves the directory.
 */
export function resolvePath(from: string, ref: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(ref)) {
    return null;
  }
  const clean = ref.split(/[?#]/)[0];
  const parts = from.split('/').slice(0, -1);
  for (const part of clean.split('/')) {
    if (part === '..') {
      if (!parts.length) {
        return null;
      }
      parts.pop();
    } else if (part !== '.' && part !== '') {
      parts.push(part);
    }
  }
  return parts.join('/') || null;
}

const MIME_TYPES: Record<string, string> = {
  css: 'text/css',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  js: 'text/javascript',
  json: 'application/json',
  otf: 'font/otf',
  png: 'image/png',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2'
};

function dataUri(content: ArrayBuffer, path: string): string {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  const mime = MIME_TYPES[extension] ?? 'application/octet-stream';
  const view = new Uint8Array(content);
  let binary = '';
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function decode(content: ArrayBuffer): string {
  return new TextDecoder().decode(content);
}
