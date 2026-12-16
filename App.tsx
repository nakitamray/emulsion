import { Asset } from 'expo-asset';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { CapturedFrame } from './modules/emulsion-optics';
import { DevelopScreen } from './src/screens/DevelopScreen';
import { ViewfinderScreen } from './src/screens/ViewfinderScreen';
import { color } from './src/theme/tokens';

type Scene = { name: 'viewfinder' } | { name: 'develop'; frame: CapturedFrame };

/** Demo shutter window: opened two minutes ago, closes in eight. Replaced by the daily call once sync lands. */
const DEMO_WINDOW = { opensAt: Date.now() - 120_000, closesAt: Date.now() + 480_000 };

export default function App() {
  const [fontsLoaded] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  });
  const [scene, setScene] = useState<Scene>(initialScene);

  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: color.bodyBlack }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {scene.name === 'viewfinder' && (
          <ViewfinderScreen window={DEMO_WINDOW} onCaptured={(frame) => setScene({ name: 'develop', frame })} />
        )}
        {scene.name === 'develop' && (
          <DevelopScreen frame={scene.frame} onReshoot={() => setScene({ name: 'viewfinder' })} onBind={() => setScene({ name: 'viewfinder' })} />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** In the browser preview, `?scene=develop` jumps straight to a screen for design review. */
function initialScene(): Scene {
  if (typeof window !== 'undefined' && 'location' in window) {
    const s = new URLSearchParams(window.location.search).get('scene');
    if (s === 'develop') {
      return { name: 'develop', frame: { uri: Asset.fromModule(require('./assets/preview/scene.jpg')).uri, width: 1600, height: 900, takenAt: Date.now(), optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 } } };
    }
  }
  return { name: 'viewfinder' };
}
