import { requireNativeModule, requireNativeView } from 'expo';
import { forwardRef, type ComponentType } from 'react';

import type { CutResult, PermissionResponse, ViewfinderHandle, ViewfinderProps } from './src/types';

export * from './src/types';

interface OpticsNative {
  requestCameraPermission(): Promise<PermissionResponse>;
  getCameraPermission(): Promise<PermissionResponse>;
  cutSubject(uri: string, maxEdge?: number): Promise<CutResult>;
}

const Native = requireNativeModule<OpticsNative>('EmulsionOptics');
const NativeViewfinder: ComponentType<ViewfinderProps & { ref?: unknown }> = requireNativeView('EmulsionOptics');

export const requestCameraPermission = () => Native.requestCameraPermission();
export const getCameraPermission = () => Native.getCameraPermission();
export const cutSubject = (uri: string, maxEdge = 1280) => Native.cutSubject(uri, maxEdge);

/** The native viewfinder exposes `capture()` directly on its ref. */
export const Viewfinder = forwardRef<ViewfinderHandle, ViewfinderProps>((props, ref) => (
  <NativeViewfinder {...props} ref={ref} />
));
Viewfinder.displayName = 'Viewfinder';
