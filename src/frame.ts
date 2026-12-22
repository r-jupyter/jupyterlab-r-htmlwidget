/**
 * The view's page, in an iframe sandboxed with `allow-scripts` only: its
 * origin is opaque, so widgets can't reach JupyterLab, nor clash with it or
 * with each other.
 *
 * The page starts with the code of `frameMain()`: a Shiny shim, so that
 * widgets run in Shiny mode, and a loader. The view then sends it, with
 * `postMessage`, the widget's dependencies and HTML, and its custom
 * messages; the page sends back the inputs that the widget sets, and its
 * height. These messages are between the view and its page, not part of
 * PROTOCOL.md.
 */

/** A file for the page: a URL, or its bytes, or its text. */
export interface IFrameFile {
  url?: string;
  bytes?: ArrayBuffer;
  text?: string;
  attributes?: Record<string, string>;
  /**
   * Served by this package's server extension, with CORS: loading it in
   * CORS mode lets the page see the messages of the errors it throws.
   */
  cors?: boolean;
}

/** A dependency for the page, with its files ready to load. */
export interface IFrameDependency {
  name: string;
  version: string;
  scripts: IFrameFile[];
  stylesheets: IFrameFile[];
  attachments: (IFrameFile & { key: string })[];
  head: string | null;
}

/** From the view to its page. */
export type ToFrame =
  | {
      type: 'render';
      html: string;
      head: string;
      dependencies: IFrameDependency[];
    }
  | { type: 'dependencies'; id: number; dependencies: IFrameDependency[] }
  | { type: 'custom'; messageType: string; message: unknown };

/** From the page to its view. */
export type FromFrame =
  | { type: 'ready' }
  | { type: 'rendered' }
  | { type: 'dependencies'; id: number }
  | { type: 'input'; name: string; value: unknown; priority?: string }
  | { type: 'height'; height: number }
  | { type: 'error'; message: string };

/** The page's HTML, with the code of `frameMain()`. */
export function frameDocument(): string {
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8">',
    '<style>html, body { margin: 0; padding: 0; }</style>',
    `<script>(${frameMain.toString()})();</script>`,
    '</head><body></body></html>'
  ].join('\n');
}

/**
 * The code of the page. It is serialized into the page, so it must not use
 * anything from outside its own body.
 */
export function frameMain(): void {
  const post = (message: unknown) => window.parent.postMessage(message, '*');

  // The Shiny shim: what widgets call, and no more.
  const handlers = new Map<string, (message: unknown) => void>();

  class Binding {
    find(): unknown[] {
      return [];
    }
    getId(el: HTMLElement): string {
      return el.id;
    }
    getValue(): unknown {
      return null;
    }
    subscribe(): void {}
    unsubscribe(): void {}
  }

  class Registry {
    bindings: { binding: any; name: string; priority?: number }[] = [];
    register(binding: any, name: string, priority?: number): void {
      this.bindings.push({ binding, name, priority });
    }
    getBindings() {
      return this.bindings;
    }
  }

  const setInput = (
    name: string,
    value: unknown,
    options?: { priority?: string }
  ) => {
    post({
      type: 'input',
      name,
      // Widgets may set values that structured cloning can't copy.
      value: JSON.parse(JSON.stringify(value === undefined ? null : value)),
      priority: options && options.priority
    });
  };

  const outputBindings = new Registry();
  (window as any).Shiny = {
    InputBinding: Binding,
    OutputBinding: Binding,
    inputBindings: new Registry(),
    outputBindings,
    setInputValue: setInput,
    onInputChange: setInput,
    addCustomMessageHandler: (
      type: string,
      handler: (message: unknown) => void
    ) => {
      handlers.set(type, handler);
    },
    // The view loads the dependencies of a custom message before it.
    renderDependencies: () => {},
    bindAll: () => {},
    unbindAll: () => {}
  };

  // Loading dependencies, once each, in order.
  const loaded = new Set<string>();

  const loadFile = (element: HTMLElement): Promise<void> =>
    new Promise(resolve => {
      element.addEventListener('load', () => resolve());
      element.addEventListener('error', () => {
        post({ type: 'error', message: `Failed to load ${element.outerHTML}` });
        resolve();
      });
      document.head.appendChild(element);
    });

  const setAttributes = (
    element: HTMLElement,
    attributes?: Record<string, string>
  ) => {
    for (const [name, value] of Object.entries(attributes || {})) {
      element.setAttribute(name, value);
    }
  };

  const loadDependency = async (dependency: any) => {
    const key = `${dependency.name}@${dependency.version}`;
    if (loaded.has(key)) {
      return;
    }
    loaded.add(key);

    for (const file of dependency.stylesheets) {
      if (file.url) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = file.url;
        setAttributes(link, file.attributes);
        await loadFile(link);
      } else {
        const style = document.createElement('style');
        style.textContent = file.text || '';
        document.head.appendChild(style);
      }
    }

    // htmlwidgets finds attachments by these links.
    for (const file of dependency.attachments) {
      const link = document.createElement('link');
      link.id = `${dependency.name}-${file.key}-attachment`;
      link.rel = 'attachment';
      link.href = file.url || '';
      document.head.appendChild(link);
    }

    if (dependency.head) {
      document.head.insertAdjacentHTML('beforeend', dependency.head);
    }

    for (const file of dependency.scripts) {
      const script = document.createElement('script');
      // Bytes become a URL of the page's own origin.
      script.src =
        file.url ||
        URL.createObjectURL(
          new Blob([file.bytes], { type: 'text/javascript' })
        );
      script.async = false;
      if (file.cors) {
        script.crossOrigin = 'anonymous';
      }
      setAttributes(script, file.attributes);
      await loadFile(script);
    }
  };

  // Render the widgets as Shiny does, through the output bindings that
  // htmlwidgets registers. Leaflet, for one, registers its map for proxies
  // only for Shiny outputs. The page finds their elements itself, as the
  // bindings would: their find() needs jQuery, which Shiny always has and
  // widgets such as reactable or echarts4r don't load.
  const renderWidgets = () => {
    const widgets = document.querySelectorAll<HTMLElement>('.html-widget');
    widgets.forEach(el => {
      el.classList.add('html-widget-output', 'shiny-bound-output');
      // As reactableOutput() does: reactable names its inputs and its
      // handler for custom messages after it.
      if (el.classList.contains('reactable')) {
        el.setAttribute('data-reactable-output', el.id);
      }
    });
    for (const { binding, name } of outputBindings.getBindings()) {
      const found = document.querySelectorAll<HTMLElement>(
        `.html-widget-output.${CSS.escape(name)}`
      );
      for (const el of Array.from(found)) {
        const script = document.querySelector(`script[data-for="${el.id}"]`);
        if (!script || !script.textContent) {
          continue;
        }
        try {
          binding.renderValue(el, {
            ...JSON.parse(script.textContent),
            deps: []
          });
        } catch (e) {
          post({ type: 'error', message: `${name}: ${String(e)}` });
        }
      }
    }
  };

  let queue: Promise<void> = Promise.resolve();
  const enqueue = (task: () => Promise<void> | void) => {
    queue = queue.then(task).catch(e => {
      post({ type: 'error', message: String(e) });
    });
  };

  window.addEventListener('message', event => {
    if (event.source !== window.parent) {
      return;
    }
    const message = event.data;
    switch (message && message.type) {
      case 'render':
        enqueue(async () => {
          for (const dependency of message.dependencies) {
            await loadDependency(dependency);
          }
          if (message.head) {
            document.head.insertAdjacentHTML('beforeend', message.head);
          }
          document.body.innerHTML = message.html;
          renderWidgets();
          post({ type: 'rendered' });
        });
        break;
      case 'dependencies':
        enqueue(async () => {
          for (const dependency of message.dependencies) {
            await loadDependency(dependency);
          }
          post({ type: 'dependencies', id: message.id });
        });
        break;
      case 'custom':
        enqueue(() => {
          const handler = handlers.get(message.messageType);
          if (handler) {
            handler(message.message);
          } else {
            post({
              type: 'error',
              message: `No handler for custom messages of type ${message.messageType}`
            });
          }
        });
        break;
    }
  });

  window.addEventListener('error', event => {
    const where = event.filename
      ? ` (${event.filename}:${event.lineno}:${event.colno})`
      : '';
    const stack =
      event.error && event.error.stack ? `\n${event.error.stack}` : '';
    post({ type: 'error', message: `${event.message}${where}${stack}` });
  });

  // The view resizes to the page's height.
  let height = -1;
  const reportHeight = () => {
    const h = Math.ceil(
      document.documentElement.getBoundingClientRect().height
    );
    if (h !== height) {
      height = h;
      post({ type: 'height', height: h });
    }
  };
  new ResizeObserver(reportHeight).observe(document.documentElement);

  post({ type: 'ready' });
}
