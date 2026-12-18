/**
 * The comm between the R package jupyter.htmlwidgets and this extension:
 * PROTOCOL.md is the contract. The notebook's output names a widget; the
 * extension opens a comm for each view of it.
 */

/** The comm target, which R registers in the kernel. */
export const COMM_TARGET = 'r-jupyter.htmlwidget';

/** The MIME type of the outputs. */
export const MIME_TYPE = 'application/vnd.r-jupyter.htmlwidget+json';

/** The versions of the protocol this extension speaks. */
export const PROTOCOL_VERSIONS = [1];

/** The data of an output. */
export interface IOutputData {
  version: number;
  widget_id: string;
}

/** A file of a dependency, in the manifest. */
export interface IManifestFile {
  path: string;
  hash?: string;
  size?: number;
  url?: string;
  attributes?: Record<string, string>;
}

/** A dependency, in the manifest. */
export interface IManifestDependency {
  name: string;
  version: string;
  directory: string | null;
  all_files: boolean;
  scripts: IManifestFile[];
  stylesheets: IManifestFile[];
  attachments: (IManifestFile & { key: string })[];
  head: string | null;
}

export interface IRenderMessage {
  method: 'render';
  html: string;
  head: string;
  dependencies: IManifestDependency[];
}

export interface ICustomMessage {
  method: 'custom';
  type: string;
  message: unknown;
}

export interface IFileAnswer {
  dependency: string;
  version: string;
  path: string;
  hash?: string;
  buffer?: number;
  error?: string;
}

export interface IFilesMessage {
  method: 'files';
  request: number;
  files: IFileAnswer[];
}

export type KernelMessage = IRenderMessage | ICustomMessage | IFilesMessage;

/** Whether a value is an entry of the manifest: custom messages carry them. */
export function isManifestDependency(x: unknown): x is IManifestDependency {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) {
    return false;
  }
  const d = x as Record<string, unknown>;
  return (
    typeof d.name === 'string' &&
    typeof d.version === 'string' &&
    Array.isArray(d.scripts) &&
    Array.isArray(d.stylesheets) &&
    typeof d.all_files === 'boolean'
  );
}

/** The manifest entries in a custom message, wherever they are. */
export function findDependencies(x: unknown): IManifestDependency[] {
  const found: IManifestDependency[] = [];
  const walk = (value: unknown) => {
    if (isManifestDependency(value)) {
      found.push(value);
    } else if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (typeof value === 'object' && value !== null) {
      Object.values(value).forEach(walk);
    }
  };
  walk(x);
  return found;
}
