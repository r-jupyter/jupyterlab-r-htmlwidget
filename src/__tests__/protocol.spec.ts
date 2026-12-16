import { findDependencies } from '../protocol';

describe('findDependencies', () => {
  const entry = {
    name: 'leaflet-markercluster',
    version: '1.1.0',
    directory: '/library/leaflet/htmlwidgets/plugins/Leaflet.markercluster',
    all_files: true,
    scripts: [],
    stylesheets: [],
    attachments: [],
    head: null
  };

  it('finds manifest entries wherever a message has them', () => {
    // As leaflet's proxy sends them: in the calls, next to their method.
    const message = {
      id: 'map',
      calls: [
        { method: 'setView', args: [[48.85, 2.35], 5, {}] },
        { dependencies: [entry], method: 'addMarkers', args: [] }
      ]
    };
    expect(findDependencies(message)).toEqual([entry]);
  });

  it('ignores what only looks like one', () => {
    expect(
      findDependencies({ name: 'x', version: '1', scripts: 'a.js' })
    ).toEqual([]);
    expect(findDependencies(null)).toEqual([]);
    expect(findDependencies([1, 'a', [{}]])).toEqual([]);
  });
});
