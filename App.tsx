import { InterTight_300Light, InterTight_400Regular, InterTight_500Medium } from '@expo-google-fonts/inter-tight';
import { Asset } from 'expo-asset';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { CapturedFrame } from './modules/emulsion-optics';
import { deleteEntry, groupDays, loadEntries, saveEntry, type Entry } from './src/lib/library';
import { previewEntries, previewParams } from './src/lib/preview';
import { DayScreen } from './src/screens/DayScreen';
import { DevelopScreen } from './src/screens/DevelopScreen';
import { HomeScreen, type HomeMode } from './src/screens/HomeScreen';
import { PhotoScreen } from './src/screens/PhotoScreen';
import { ViewfinderScreen } from './src/screens/ViewfinderScreen';
import { color } from './src/theme/tokens';

type Scene =
  | { name: 'home'; arriving?: string | null }
  | { name: 'viewfinder' }
  | { name: 'develop'; frame: CapturedFrame }
  | { name: 'day'; date: string }
  | { name: 'photo'; date: string; index: number; from: 'home' | 'day' };

export default function App() {
  const [fontsLoaded] = useFonts({ InterTight_300Light, InterTight_400Regular, InterTight_500Medium });
  const [scene, setScene] = useState<Scene>(initialScene);
  const [mode, setMode] = useState<HomeMode>((previewParams()?.get('mode') as HomeMode) ?? 'rings');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const days = useMemo(() => groupDays(entries ?? []), [entries]);

  const reload = useCallback(async () => {
    const own = await loadEntries();
    const preview = previewParams()?.has('seed') ? await previewEntries() : [];
    setEntries([...own, ...preview]);
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const openDay = useCallback(
    (date: string) => {
      const day = days.find((d) => d.date === date);
      if (!day) return;
      setScene(day.entries.length === 1 ? { name: 'photo', date, index: 0, from: 'home' } : { name: 'day', date });
    },
    [days],
  );

  // Android back walks back toward home.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (scene.name === 'home') return false;
      if (scene.name === 'develop') setScene({ name: 'viewfinder' });
      else if (scene.name === 'photo' && scene.from === 'day') setScene({ name: 'day', date: scene.date });
      else setScene({ name: 'home' });
      return true;
    });
    return () => sub.remove();
  }, [scene]);

  if (!fontsLoaded || !entries) return <View style={{ flex: 1, backgroundColor: color.black }} />;

  const day = 'date' in scene ? days.find((d) => d.date === scene.date) : undefined;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.black }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {scene.name === 'home' && (
          <HomeScreen
            days={days}
            mode={mode}
            onMode={setMode}
            arriving={scene.arriving}
            onDay={openDay}
            onShoot={() => setScene({ name: 'viewfinder' })}
          />
        )}
        {scene.name === 'viewfinder' && (
          <ViewfinderScreen onCaptured={(frame) => setScene({ name: 'develop', frame })} onClose={() => setScene({ name: 'home' })} />
        )}
        {scene.name === 'develop' && (
          <DevelopScreen
            frame={scene.frame}
            onAgain={() => setScene({ name: 'viewfinder' })}
            onKeep={async (dev, choice) => {
              const entry = await saveEntry(dev, choice.stockId, choice.finish);
              await reload();
              setMode('rings');
              setScene({ name: 'home', arriving: entry.date });
            }}
          />
        )}
        {scene.name === 'day' && day && (
          <DayScreen day={day} onBack={() => setScene({ name: 'home' })} onOpen={(index) => setScene({ name: 'photo', date: day.date, index, from: 'day' })} />
        )}
        {scene.name === 'photo' && day && (
          <PhotoScreen
            entries={day.entries}
            index={scene.index}
            onBack={() => setScene(scene.from === 'day' ? { name: 'day', date: day.date } : { name: 'home' })}
            onDelete={async (e) => {
              await deleteEntry(e.id);
              await reload();
              setScene({ name: 'home' });
            }}
          />
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** In the browser preview, `?scene=` jumps straight to a screen for design review. */
function initialScene(): Scene {
  const q = previewParams();
  const s = q?.get('scene');
  if (s === 'develop') {
    return {
      name: 'develop',
      frame: { uri: Asset.fromModule(require('./assets/preview/scene.jpg')).uri, width: 1600, height: 900, takenAt: Date.now(), optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 } },
    };
  }
  if (s === 'viewfinder') return { name: 'viewfinder' };
  if (s === 'photo' || s === 'day') {
    const d = new Date(Date.now() - Number(q?.get('ago') ?? 0) * 86_400_000);
    const p = (n: number) => String(n).padStart(2, '0');
    const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return s === 'day' ? { name: 'day', date } : { name: 'photo', date, index: Number(q?.get('i') ?? 0), from: 'home' };
  }
  return { name: 'home', arriving: q?.get('arrive') ?? null };
}
