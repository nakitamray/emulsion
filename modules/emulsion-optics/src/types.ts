import type { ViewProps } from 'react-native';

export interface Optics {
  /** 35mm-equivalent focal length, e.g. 26. */
  focalLength35mm?: number;
  aperture?: number;
  iso?: number;
}

export interface CapturedFrame {
  uri: string;
  width: number;
  height: number;
  takenAt: number;
  optics: Optics;
}

export interface CutResult {
  /** Transparent, tightly-cropped subject. Null when no clear subject was found. */
  cutoutUri: string | null;
  /** Downscaled full frame (always present). */
  frameUri: string;
  width: number;
  height: number;
  /** Share of the frame the subject covers, 0..1. */
  coverage: number;
  /** Where the cutout sat in the frame, as fractions (0..1) of the frame size. */
  box: { x: number; y: number; width: number; height: number } | null;
  /** Set when the cut was skipped and the full frame stands in for it. */
  note?: string | null;
}

export interface PermissionResponse {
  granted: boolean;
  canAskAgain: boolean;
  status: 'granted' | 'denied' | 'undetermined';
}

export interface ViewfinderProps extends ViewProps {
  facing?: 'back' | 'front';
  active?: boolean;
  paletteIntervalMs?: number;
  onReady?: (e: { nativeEvent: { optics: Optics } }) => void;
  onPalette?: (e: { nativeEvent: { colors: string[] } }) => void;
  onError?: (e: { nativeEvent: { message: string } }) => void;
}

export interface ViewfinderHandle {
  capture(): Promise<CapturedFrame>;
}
