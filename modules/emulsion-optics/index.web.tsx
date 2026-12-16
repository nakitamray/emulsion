/**
 * Web stand-in for the native optics module.
 *
 * There is no CameraX in a browser, so the "viewfinder" slowly pans across a
 * bundled still and runs the real TypeScript swatch extractor on each frame.
 * Used for designing screens on a laptop; it never ships in the Android build.
 */
import { Asset } from 'expo-asset';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { extractSwatches, type Lab } from '../../src/color';
import type { CutResult, PermissionResponse, ViewfinderHandle, ViewfinderProps } from './src/types';

export * from './src/types';

const SCENE = require('../../assets/preview/scene.jpg');
const CUTOUT = require('../../assets/preview/cutout.webp');

const uriOf = (mod: number) => Asset.fromModule(mod).uri;

const granted: PermissionResponse = { granted: true, canAskAgain: true, status: 'granted' };
export const requestCameraPermission = async () => granted;
export const getCameraPermission = async () => granted;

export async function cutSubject(_uri: string): Promise<CutResult> {
  await new Promise((r) => setTimeout(r, 400));
  return { cutoutUri: uriOf(CUTOUT), frameUri: uriOf(SCENE), width: 840, height: 800, coverage: 0.36, box: { x: 372 / 1600, y: 48 / 900, width: 840 / 1600, height: 800 / 900 } };
}

function loadPixels(uri: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = 96;
      const h = Math.round((img.height / img.width) * w);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ data: ctx.getImageData(0, 0, w, h).data, w, h });
    };
    img.onerror = reject;
    img.src = uri;
  });
}

export const Viewfinder = forwardRef<ViewfinderHandle, ViewfinderProps>(
  ({ onReady, onPalette, paletteIntervalMs = 160, active = true, style, ...rest }, ref) => {
    const [t, setT] = useState(0);
    const warm = useRef<Lab[] | undefined>(undefined);

    useImperativeHandle(ref, () => ({
      capture: async () => ({
        uri: uriOf(SCENE),
        width: 1600,
        height: 900,
        takenAt: Date.now(),
        optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 },
      }),
    }));

    useEffect(() => {
      onReady?.({ nativeEvent: { optics: { focalLength35mm: 26, aperture: 1.8 } } });
    }, []);

    useEffect(() => {
      if (!active) return;
      let alive = true;
      let px: Awaited<ReturnType<typeof loadPixels>> | null = null;
      loadPixels(uriOf(SCENE)).then((p) => (px = p));
      const id = setInterval(() => {
        if (!alive || !px) return;
        const phase = (Date.now() / 4000) % (Math.PI * 2);
        setT(phase);
        // Sample a window that drifts like a hand-held pan.
        const { data, w, h } = px;
        const win = Math.round(Math.min(w, h) * 0.85);
        const ox = Math.round(((Math.sin(phase) + 1) / 2) * (w - win));
        const oy = Math.round(((Math.cos(phase * 0.7) + 1) / 2) * (h - win));
        const crop = new Uint8Array(win * win * 4);
        for (let y = 0; y < win; y++) {
          const src = ((oy + y) * w + ox) * 4;
          crop.set(data.subarray(src, src + win * 4), y * win * 4);
        }
        const swatches = extractSwatches(crop, { warmStart: warm.current, iterations: 4 });
        warm.current = swatches.map((s) => s.lab);
        onPalette?.({ nativeEvent: { colors: swatches.map((s) => s.hex) } });
      }, Math.max(120, paletteIntervalMs));
      return () => {
        alive = false;
        clearInterval(id);
      };
    }, [active, paletteIntervalMs]);

    const dx = Math.sin(t) * 18;
    const dy = Math.cos(t * 0.7) * 12;

    return (
      <View style={[style, { overflow: 'hidden', backgroundColor: '#000' }]} {...rest}>
        <Image
          source={SCENE}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', transform: [{ scale: 1.12 }, { translateX: dx }, { translateY: dy }] }]}
        />
      </View>
    );
  },
);
Viewfinder.displayName = 'Viewfinder';
