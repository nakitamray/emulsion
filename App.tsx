import { Asset } from 'expo-asset';
import { CutiveMono_400Regular } from '@expo-google-fonts/cutive-mono';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { IMFellEnglish_400Regular, IMFellEnglish_400Regular_Italic } from '@expo-google-fonts/im-fell-english';
import { IMFellEnglishSC_400Regular } from '@expo-google-fonts/im-fell-english-sc';
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import { VT323_400Regular } from '@expo-google-fonts/vt323';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { CapturedFrame } from './modules/emulsion-optics';
import { FILMS, defaultFinish, type FilmStockId, type Finish } from './src/color';
import type { DevelopedFrame } from './src/lib/develop';
import { bindVolume, loadShelf, ME, samplePress, type Volume } from './src/lib/library';
import { DevelopScreen } from './src/screens/DevelopScreen';
import { ShelfScreen } from './src/screens/ShelfScreen';
import { ViewfinderScreen } from './src/screens/ViewfinderScreen';
import { VolumeScreen } from './src/screens/VolumeScreen';
import { color } from './src/theme/tokens';

type Scene =
  | { name: 'shelf'; arriving?: string | null }
  | { name: 'viewfinder' }
  | { name: 'develop'; frame: CapturedFrame }
  | { name: 'volume'; id: string };

/** Demo shutter window: opened two minutes ago, closes in eight. Replaced by the daily call once sync lands. */
const DEMO_WINDOW = { opensAt: Date.now() - 120_000, closesAt: Date.now() + 480_000 };

export default function App() {
  const [fontsLoaded] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IMFellEnglish_400Regular,
    IMFellEnglish_400Regular_Italic,
    IMFellEnglishSC_400Regular,
    CutiveMono_400Regular,
    VT323_400Regular,
  });
  const [scene, setScene] = useState<Scene>(initialScene);
  const [volumes, setVolumes] = useState<Volume[] | null>(null);

  const reload = useCallback(async () => {
    const shelf = await loadShelf();
    setVolumes(isPreview() && !shelf.some((v) => v.owner.self) ? [...shelf, previewOwn()].sort((a, b) => a.takenAt - b.takenAt) : shelf);
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  // Android back walks back toward the shelf.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (scene.name === 'shelf') return false;
      setScene(scene.name === 'develop' ? { name: 'viewfinder' } : { name: 'shelf' });
      return true;
    });
    return () => sub.remove();
  }, [scene.name]);

  const onBind = useCallback(
    async (dev: DevelopedFrame, choice: { stockId: FilmStockId; finish: Finish }) => {
      const vol = await bindVolume(dev, choice.stockId, choice.finish);
      await reload();
      setScene({ name: 'shelf', arriving: vol.id });
    },
    [reload],
  );

  if (!fontsLoaded || !volumes) return <View style={{ flex: 1, backgroundColor: color.bodyBlack }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {scene.name === 'shelf' && (
          <ShelfScreen
            volumes={volumes}
            arriving={scene.arriving}
            onOpen={(v) => setScene({ name: 'volume', id: v.id })}
            onCamera={() => setScene({ name: 'viewfinder' })}
          />
        )}
        {scene.name === 'viewfinder' && (
          <ViewfinderScreen window={DEMO_WINDOW} onCaptured={(frame) => setScene({ name: 'develop', frame })} />
        )}
        {scene.name === 'develop' && (
          <DevelopScreen frame={scene.frame} onReshoot={() => setScene({ name: 'viewfinder' })} onBind={onBind} />
        )}
        {scene.name === 'volume' && (
          <VolumeScreen
            volumes={volumes}
            id={scene.id}
            onClose={() => setScene({ name: 'shelf' })}
            onCollected={reload}
          />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function isPreview() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'location' in window;
}

/** Your own volume for browser previews, using the test photo. */
function previewOwn(): Volume {
  const s = samplePress();
  const t = new Date();
  t.setHours(12, 18, 0, 0);
  return {
    ...s[0],
    id: 'preview-own',
    owner: ME,
    date: s[s.length - 1].date,
    takenAt: t.getTime(),
    stockId: 'PORTRA_400',
    finish: defaultFinish(FILMS.PORTRA_400, true),
    swatches: ['#C9A27A', '#8A5A3A', '#E9DCC4', '#3B2A22'],
    place: 'GREYHOUSE · W. LAFAYETTE',
    optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 },
    collectedBy: ['MO', 'AV'],
    seed: 0.4242,
  };
}

/** In the browser preview, `?scene=` jumps straight to a screen for design review. */
function initialScene(): Scene {
  if (isPreview()) {
    const q = new URLSearchParams(window.location.search);
    const s = q.get('scene');
    if (s === 'develop') {
      return { name: 'develop', frame: { uri: Asset.fromModule(require('./assets/preview/scene.jpg')).uri, width: 1600, height: 900, takenAt: Date.now(), optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 } } };
    }
    if (s === 'viewfinder') return { name: 'viewfinder' };
    if (s === 'volume') return { name: 'volume', id: q.get('id') ?? 'preview-own' };
    if (s === 'arrive') return { name: 'shelf', arriving: 'preview-own' };
  }
  return { name: 'shelf' };
}
