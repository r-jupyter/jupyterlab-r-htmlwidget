import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { ITranslator, nullTranslator } from '@jupyterlab/translation';

import { CapabilityAnnouncer } from './capabilities';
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

    // Kernels can tell that this frontend renders the widgets, which R checks
    // with hera::frontend_has(). Only notebooks render them.
    const announcer = new CapabilityAnnouncer({
      [COMM_TARGET]: { protocols: PROTOCOL_VERSIONS }
    });
    const addToNotebook = (panel: NotebookPanel) => {
      panel.content.rendermime.addFactory(
        rendererFactory(panel.sessionContext, trans),
        0
      );
      announcer.watch(panel.sessionContext);
    };
    notebooks?.forEach(addToNotebook);
    notebooks?.widgetAdded.connect((_, panel) => addToNotebook(panel));
  }
};

export default plugin;
