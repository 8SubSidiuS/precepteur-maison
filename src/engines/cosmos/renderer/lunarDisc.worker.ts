import { paintLunarDisc, type LunarMaps, type LunarWorkerRequest } from './lunarDisc';

const maps: Partial<LunarMaps> = {};
self.onmessage = ({ data }: MessageEvent<LunarWorkerRequest>) => {
  if ('maps' in data) {
    Object.assign(maps, data.maps);
    return;
  }
  if (!maps.color || !maps.terrain) throw new Error('Missing lunar material');
  const { view, resolution, close, longExposure } = data.draw;
  const frame = new ImageData(resolution, resolution);
  paintLunarDisc(frame, view, { color: maps.color, terrain: maps.terrain }, close, longExposure);
  self.postMessage(frame.data.buffer, { transfer: [frame.data.buffer] });
};
