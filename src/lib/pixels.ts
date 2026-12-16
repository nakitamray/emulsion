import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';

/**
 * Decode an image and return its pixels downsampled to fit `size`x`size`,
 * as unpremultiplied RGBA. This is the input the swatch and film-stock code
 * expects, and 64x64 keeps it well under a frame on any phone.
 */
export async function readDownsampled(uri: string, size = 64): Promise<Uint8Array> {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error(`Could not decode ${uri}`);

  const scale = size / Math.max(image.width(), image.height());
  const w = Math.max(1, Math.round(image.width() * scale));
  const h = Math.max(1, Math.round(image.height() * scale));

  const surface = Skia.Surface.Make(w, h);
  if (!surface) throw new Error('Could not allocate a pixel surface');
  const canvas = surface.getCanvas();
  canvas.drawImageRect(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(0, 0, w, h),
    Skia.Paint(),
  );
  const pixels = surface.makeImageSnapshot().readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  if (!pixels) throw new Error('Could not read pixels');
  return pixels instanceof Uint8Array ? pixels : Uint8Array.from(pixels, (v) => Math.round(v * 255));
}
