import type { ISessionContext } from '@jupyterlab/apputils';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import type { Kernel, KernelMessage as KM } from '@jupyterlab/services';
import type { TranslationBundle } from '@jupyterlab/translation';
import { Widget } from '@lumino/widgets';

import { FetchFiles, IFilesAnswer, prepareDependencies } from './files';
import { frameDocument, FromFrame, ToFrame } from './frame';
import {
  COMM_TARGET,
  findDependencies,
  ICustomMessage,
  IFilesMessage,
  IOutputData,
  IRenderMessage,
  KernelMessage,
  MIME_TYPE,
  PROTOCOL_VERSIONS
} from './protocol';
import { RenderQueue } from './queue';

/**
 * A view of a widget: the output of a notebook, rendered live. It opens a
 * comm to R with the widget's id (PROTOCOL.md), and shows the widget in a
 * sandboxed iframe, whose page it feeds.
 */
export class HTMLWidgetView extends Widget implements IRenderMime.IRenderer {
  constructor(
    sessionContext: ISessionContext | null,
    trans: TranslationBundle
  ) {
    super();
    this._sessionContext = sessionContext;
    this._trans = trans;
    this.addClass('jp-RHTMLWidget');
    // For the view's lifetime: JupyterLab may detach outputs, as when it
    // virtualizes a long notebook, and the page's messages still count.
    window.addEventListener('message', this.onFrameMessage);
  }

  async renderModel(model: IRenderMime.IMimeModel): Promise<void> {
    this.reset();

    const data = model.data[MIME_TYPE] as unknown as IOutputData | undefined;
    if (
      !data ||
      typeof data.widget_id !== 'string' ||
      !PROTOCOL_VERSIONS.includes(data.version)
    ) {
      this.showStatus(
        this._trans.__(
          "This widget needs version %1 of the htmlwidget protocol, which this extension doesn't speak.",
          String(data?.version)
        )
      );
      return;
    }

    // A page that opens a notebook renders its outputs before it connects
    // to the notebook's kernel: the view waits for the session.
    const rendering = ++this._renderings;
    const kernel = await this.kernel();
    if (rendering !== this._renderings || this.isDisposed) {
      return;
    }
    if (!kernel) {
      this.showStatus(
        this._trans.__('No kernel: run the cell to show the widget live.')
      );
      return;
    }

    this.openComm(kernel, data);
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.reset();
    window.removeEventListener('message', this.onFrameMessage);
    super.dispose();
  }

  /** The notebook's kernel, once its session is ready, if it has one. */
  private async kernel(): Promise<Kernel.IKernelConnection | null> {
    const sessionContext = this._sessionContext;
    if (!sessionContext) {
      return null;
    }
    if (!sessionContext.session?.kernel && !sessionContext.isReady) {
      try {
        await sessionContext.ready;
      } catch {
        return null;
      }
    }
    return sessionContext.session?.kernel ?? null;
  }

  private openComm(kernel: Kernel.IKernelConnection, data: IOutputData): void {
    const comm = kernel.createComm(COMM_TARGET);
    this._comm = comm;

    comm.onMsg = (msg: KM.ICommMsgMsg) => {
      if (this._comm !== comm) {
        return;
      }
      const message = msg.content.data as unknown as KernelMessage;
      const buffers = (msg.buffers ?? []).map(toArrayBuffer);
      this.handleKernelMessage(message, buffers);
    };

    comm.onClose = (msg: KM.ICommCloseMsg) => {
      if (this._comm !== comm) {
        return;
      }
      this._comm = null;
      const reason = (msg.content.data as { reason?: string } | undefined)
        ?.reason;
      this.showStatus(
        reason === 'unsupported-version'
          ? this._trans.__(
              "R doesn't speak this extension's version of the htmlwidget protocol: update jupyter.htmlwidgets or this extension."
            )
          : this._trans.__(
              'This widget is no longer available: run the cell again to show it.'
            )
      );
    };

    comm.open({ version: data.version, widget_id: data.widget_id });
  }

  private handleKernelMessage(
    message: KernelMessage,
    buffers: ArrayBuffer[]
  ): void {
    switch (message.method) {
      case 'render':
        this._queue.add(current => this.render(message, current), true);
        break;
      case 'custom':
        this._queue.add(current => this.custom(message, current));
        break;
      case 'files':
        this.answerFiles(message, buffers);
        break;
    }
  }

  /**
   * A new page for each render, as for a new payload. A later render
   * replaces it, while it loads too.
   */
  private async render(
    message: IRenderMessage,
    current: () => boolean
  ): Promise<void> {
    const dependencies = await prepareDependencies(
      message.dependencies,
      this.fetchFiles
    );
    if (!current()) {
      return;
    }
    const frame = await this.newFrame();
    if (!current()) {
      return;
    }
    this.postToFrame(frame, {
      type: 'render',
      html: message.html,
      head: message.head,
      dependencies
    });
  }

  /**
   * The dependencies a custom message carries load before it. The page's
   * own queue applies it after the render before it.
   */
  private async custom(
    message: ICustomMessage,
    current: () => boolean
  ): Promise<void> {
    const frame = this._frame;
    if (!frame) {
      return;
    }
    const manifest = findDependencies(message.message);
    if (manifest.length) {
      const dependencies = await prepareDependencies(manifest, this.fetchFiles);
      if (!current()) {
        return;
      }
      const id = ++this._requests;
      const loaded = new Promise<void>(resolve => {
        this._dependenciesLoaded.set(id, resolve);
      });
      this.postToFrame(frame, { type: 'dependencies', id, dependencies });
      await loaded;
      if (!current()) {
        return;
      }
    }
    this.postToFrame(frame, {
      type: 'custom',
      messageType: message.type,
      message: message.message
    });
  }

  /** Ask R for files, over the comm. */
  private fetchFiles: FetchFiles = files => {
    const comm = this._comm;
    if (!comm) {
      return Promise.resolve({ files: [], buffers: [] });
    }
    const request = ++this._requests;
    return new Promise<IFilesAnswer>(resolve => {
      this._fileRequests.set(request, resolve);
      comm.send({ method: 'files', request, files: files as any });
    });
  };

  private answerFiles(message: IFilesMessage, buffers: ArrayBuffer[]): void {
    const resolve = this._fileRequests.get(message.request);
    if (resolve) {
      this._fileRequests.delete(message.request);
      resolve({ files: message.files, buffers });
    }
  }

  private async newFrame(): Promise<HTMLIFrameElement> {
    this.removeFrame();
    this._status?.remove();

    const frame = document.createElement('iframe');
    frame.className = 'jp-RHTMLWidget-frame';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = this._trans.__('HTML widget');
    this._frame = frame;

    const ready = new Promise<void>(resolve => {
      this._frameReady = resolve;
    });
    frame.srcdoc = frameDocument();
    this.node.appendChild(frame);
    await ready;
    return frame;
  }

  private postToFrame(frame: HTMLIFrameElement, message: ToFrame): void {
    frame.contentWindow?.postMessage(message, '*');
  }

  private onFrameMessage = (event: MessageEvent): void => {
    const frame = this._frame;
    if (!frame || event.source !== frame.contentWindow) {
      return;
    }
    const message = event.data as FromFrame;
    switch (message.type) {
      case 'ready':
        this._frameReady?.();
        break;
      case 'rendered':
        this._comm?.send({ method: 'rendered' });
        break;
      case 'dependencies':
        this._dependenciesLoaded.get(message.id)?.();
        this._dependenciesLoaded.delete(message.id);
        break;
      case 'input':
        this._comm?.send({
          method: 'input',
          name: message.name,
          value: message.value as any,
          ...(message.priority ? { priority: message.priority } : {})
        });
        break;
      case 'height':
        frame.style.height = `${message.height}px`;
        break;
      case 'error':
        console.warn('htmlwidget:', message.message);
        break;
    }
  };

  private showStatus(text: string): void {
    this.removeFrame();
    this._status?.remove();
    const status = document.createElement('div');
    status.className = 'jp-RHTMLWidget-status';
    status.textContent = text;
    this._status = status;
    this.node.appendChild(status);
  }

  private removeFrame(): void {
    this._frame?.remove();
    this._frame = null;
    this._frameReady = null;
  }

  private reset(): void {
    const comm = this._comm;
    this._comm = null;
    if (comm && !comm.isDisposed) {
      try {
        comm.close();
      } catch {
        // The kernel may be gone.
      }
    }
    this.removeFrame();
    this._status?.remove();
    this._status = null;
    this._fileRequests.clear();
    this._dependenciesLoaded.clear();
    this._queue.clear();
  }

  private _sessionContext: ISessionContext | null;
  private _trans: TranslationBundle;
  private _comm: Kernel.IComm | null = null;
  private _frame: HTMLIFrameElement | null = null;
  private _frameReady: (() => void) | null = null;
  private _status: HTMLElement | null = null;
  private _queue = new RenderQueue();
  private _requests = 0;
  private _renderings = 0;
  private _fileRequests = new Map<number, (answer: IFilesAnswer) => void>();
  private _dependenciesLoaded = new Map<number, () => void>();
}

function toArrayBuffer(buffer: ArrayBuffer | ArrayBufferView): ArrayBuffer {
  if (buffer instanceof ArrayBuffer) {
    return buffer;
  }
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
}

/** A factory of views, for the outputs of a notebook and its kernel. */
export function rendererFactory(
  sessionContext: ISessionContext | null,
  trans: TranslationBundle
): IRenderMime.IRendererFactory {
  return {
    safe: false,
    mimeTypes: [MIME_TYPE],
    createRenderer: () => new HTMLWidgetView(sessionContext, trans)
  };
}
