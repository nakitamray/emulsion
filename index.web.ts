import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { registerRootComponent } from 'expo';

// Skia draws with CanvasKit (WebAssembly) in the browser preview; load it before mounting.
LoadSkiaWeb({ locateFile: () => '/canvaskit.wasm' }).then(async () => {
  const { default: App } = await import('./App');
  registerRootComponent(App);
});
