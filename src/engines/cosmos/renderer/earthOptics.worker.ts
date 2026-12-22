import { earthOpticsTable } from '../physics/earthOptics';

const atlas = earthOpticsTable();
self.postMessage(atlas.buffer, { transfer: [atlas.buffer] });
