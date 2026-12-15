import type { Kernel } from '@jupyterlab/services';
import type { JSONValue } from '@lumino/coreutils';

/**
 * The comm between the R package jupyter.htmlwidgets and this extension
 * (PROTOCOL.md). The R package opens it with the version of the protocol it
 * speaks, in the data of comm_open; the extension closes the comm when it
 * does not know that version, and the widget shows as text.
 */
export const COMM_TARGET = 'r-jupyter.htmlwidget';

/** The versions of the protocol this extension speaks. */
export const PROTOCOL_VERSIONS = [1];

export function isSupportedVersion(version: unknown): boolean {
  return typeof version === 'number' && PROTOCOL_VERSIONS.includes(version);
}

export interface IInitMessage {
  method: 'init';
  payload: string;
}

export interface IDependency {
  name: string;
  version: string;
  scripts: string[];
  stylesheets: string[];
}

export interface IDependenciesMessage {
  method: 'dependencies';
  dependencies: IDependency[];
}

export interface IRuntimeMessage {
  method: 'runtime';
  content: string; // base64
}

interface ICustomMessage {
  method: 'custom';
  type: string;
  message: JSONValue;
}

export type HTMLWidgetMessage =
  IInitMessage | IDependenciesMessage | IRuntimeMessage | ICustomMessage;

const comms = new Map<string, Kernel.IComm>();

export function getComm(id: string): Kernel.IComm | undefined {
  return comms.get(id);
}

const closeHandlers = new Map<string, Set<() => void>>();

export function subscribeClose(
  commId: string,
  callback: () => void
): () => void {
  if (!comms.has(commId)) {
    throw new Error(`Comm not found: ${commId}`);
  }

  let handlers = closeHandlers.get(commId);

  if (!handlers) {
    handlers = new Set();
    closeHandlers.set(commId, handlers);
  }

  handlers.add(callback);

  return () => {
    handlers.delete(callback);

    if (handlers.size === 0) {
      closeHandlers.delete(commId);
    }
  };
}

const listeners = new Map<string, Set<(message: HTMLWidgetMessage) => void>>();

export function subscribe(
  id: string,
  callback: (message: HTMLWidgetMessage) => void
): () => void {
  let callbacks = listeners.get(id);

  if (!callbacks) {
    callbacks = new Set();
    listeners.set(id, callbacks);
  }

  callbacks.add(callback);

  return () => {
    callbacks!.delete(callback);

    if (callbacks!.size === 0) {
      listeners.delete(id);
    }
  };
}

export function registerCommTarget(kernel: Kernel.IKernelConnection): void {
  kernel.registerCommTarget(COMM_TARGET, (comm, msg) => {
    const version = (msg.content.data as { version?: unknown } | undefined)
      ?.version;
    if (!isSupportedVersion(version)) {
      console.warn(
        `htmlwidget comm ${comm.commId}: protocol version ${String(version)} is not supported`
      );
      comm.close({
        reason: 'unsupported-version',
        versions: PROTOCOL_VERSIONS
      });
      return;
    }

    comms.set(comm.commId, comm);

    comm.onMsg = msg => {
      const data = msg.content.data as unknown as HTMLWidgetMessage;

      for (const callback of listeners.get(comm.commId) ?? []) {
        callback(data);
      }
    };

    comm.onClose = () => {
      const id = comm.commId;
      const handlers = closeHandlers.get(id);

      comms.delete(id);
      listeners.delete(id);
      closeHandlers.delete(id);

      for (const callback of [...(handlers ?? [])]) {
        callback();
      }
    };
  });
}
