import { earthRaster, type EarthMessage } from './earthRaster';

const raster = earthRaster();
const inputs: Partial<Parameters<typeof raster>[2]> = {};
self.onmessage = ({ data }: MessageEvent<EarthMessage>) => {
  if ('inputs' in data) {
    Object.assign(inputs, data.inputs);
    return;
  }
  if (!inputs.ground || !inputs.material || !inputs.optics) throw new Error('Missing Earth material');
  const { draw } = data;
  const image = new ImageData(draw.resolution, Math.round(draw.resolution / (draw.framing?.aspect ?? 1)));
  raster(image, draw, { region:inputs.region, topography:inputs.topography, relief:inputs.relief, ground: inputs.ground, material: inputs.material, optics: inputs.optics });
  self.postMessage(image, { transfer: [image.data.buffer] });
};
