import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { ITranslator, nullTranslator } from '@jupyterlab/translation';

import { COMM_TARGET, PROTOCOL_VERSIONS } from './protocol';
// eslint-disable-next-line jupyter/prefer-lazy-imports -- the plugin registers the factory of views as it activates
import { rendererFactory } from './view';

/**
 * Views open comms to the kernel, so each notebook gets a factory of views
 * bound to its session. Elsewhere, outputs show that they need a kernel.
 */
const plugin: JupyterFrontEndPlugin<void> = {
  id: '@r-jupyter/jupyterlab-htmlwidget:plugin',
  description: 'Renders R htmlwidgets from the xeus-r kernel',
  autoStart: true,
  requires: [IRenderMimeRegistry],
  optional: [INotebookTracker, ITranslator],

  activate: (
    app: JupyterFrontEnd,
    rendermime: IRenderMimeRegistry,
    notebooks: INotebookTracker | null,
    translator: ITranslator | null
  ) => {
    const trans = (translator ?? nullTranslator).load(
      'jupyterlab_r_htmlwidget'
    );
    rendermime.addFactory(rendererFactory(null, trans), 0);

    const addToNotebook = (panel: NotebookPanel) => {
      panel.content.rendermime.addFactory(
        rendererFactory(panel.sessionContext, trans),
        0
      );
    };
    notebooks?.forEach(addToNotebook);
    notebooks?.widgetAdded.connect((_, panel) => addToNotebook(panel));

    // Tell kernels that this frontend renders the widgets, through
    // jupyterlab-frontend-capabilities, which R checks with
    // hera::frontend_has(). Its command, rather than its token, so that the
    // extension doesn't depend on it.
    void app.restored.then(() => {
      if (app.commands.hasCommand('frontend-capabilities:register')) {
        void app.commands.execute('frontend-capabilities:register', {
          name: COMM_TARGET,
          protocols: PROTOCOL_VERSIONS
        });
      } else {
        console.warn(
          'htmlwidget: jupyterlab-frontend-capabilities is not installed, so kernels show htmlwidgets as static pages.'
        );
      }
    });
  }
};

export default plugin;
