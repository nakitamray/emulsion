import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  getCameraPermission,
  requestCameraPermission,
  Viewfinder,
  type CapturedFrame,
  type ViewfinderHandle,
} from '../../modules/emulsion-optics';
import { guessStockFromSwatches } from '../color';
import { Barometer } from '../components/Barometer';
import { CropMarks } from '../components/CropMarks';
import { ShutterButton } from '../components/ShutterButton';
import { ShutterCurtain, type ShutterCurtainHandle } from '../components/ShutterCurtain';
import { TodaysRoll } from '../components/TodaysRoll';
import { color, type } from '../theme/tokens';

export interface ShutterWindow {
  opensAt: number;
  closesAt: number;
}

interface Props {
  window?: ShutterWindow;
  onCaptured: (frame: CapturedFrame) => void;
}

/** Roll = month, frame = day. December 15th is ROLL 12 · FRAME 15/31. */
function rollAndFrame(now = new Date()) {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { roll: now.getMonth() + 1, frame: now.getDate(), of: days };
}

function useCountdown(closesAt?: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!closesAt) return null;
  const left = Math.max(0, closesAt - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return { left, label: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` };
}

export function ViewfinderScreen({ window, onCaptured }: Props) {
  const insets = useSafeAreaInsets();
  const finder = useRef<ViewfinderHandle>(null);
  const curtain = useRef<ShutterCurtainHandle>(null);
  const [colors, setColors] = useState<string[]>([]);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [permission, setPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [rollOpen, setRollOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | string>('starting');

  const { roll, frame, of } = useMemo(() => rollAndFrame(), []);
  const meter = useMemo(() => guessStockFromSwatches(colors), [colors.join()]);
  const countdown = useCountdown(window?.closesAt);
  const isOpen = countdown ? countdown.left > 0 : false;

  useEffect(() => {
    (async () => {
      const current = await getCameraPermission();
      const res = current.granted ? current : await requestCameraPermission();
      setPermission(res.granted ? 'granted' : 'denied');
    })();
  }, []);

  async function fire() {
    if (busy || !finder.current) return;
    setBusy(true);
    curtain.current?.fire();
    try {
      const shot = await finder.current.capture();
      onCaptured(shot);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.body, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 18 }]}>
      <View style={styles.hud}>
        <Text style={styles.hudText}>ROLL {String(roll).padStart(2, '0')}</Text>
        <Text style={[styles.hudText, { color: isOpen ? '#FF8A6A' : color.bodyMuted }]}>
          {countdown ? (isOpen ? `● SHUTTER OPEN · ${countdown.label}` : '○ LATE FRAME · STAMPED') : '○ FREE EXPOSURE'}
        </Text>
        <Text style={styles.hudText}>
          FR {frame}/{of}
        </Text>
      </View>

      <View style={styles.window}>
        {permission === 'granted' ? (
          <Viewfinder
            ref={finder}
            style={StyleSheet.absoluteFill}
            facing={facing}
            active={!rollOpen}
            onReady={() => setCameraState('ready')}
            onError={(e) => setCameraState(e.nativeEvent.message)}
            onPalette={(e) => setColors(e.nativeEvent.colors)}
          />
        ) : (
          <View style={styles.noCamera}>
            <Text style={styles.hudText}>
              {permission === 'denied' ? 'CAMERA ACCESS IS OFF · OPEN SETTINGS' : 'LOADING FILM…'}
            </Text>
          </View>
        )}
        {permission === 'granted' && cameraState !== 'ready' && (
          <View style={[StyleSheet.absoluteFill, styles.noCamera]} pointerEvents="none">
            <Text style={[styles.hudText, { textAlign: 'center', paddingHorizontal: 24 }]}>
              {cameraState === 'starting' ? 'LOADING FILM…' : `CAMERA JAMMED · ${cameraState.toUpperCase()}`}
            </Text>
          </View>
        )}
        <CropMarks />
        <ShutterCurtain ref={curtain} />
      </View>

      <View style={styles.barometer}>
        <Barometer colors={colors} />
      </View>

      <View style={styles.meter}>
        <Text style={styles.meterKey}>METER READS</Text>
        <Text style={styles.meterValue}>{meter ? `▸ ${meter.label}` : '▸ …'}</Text>
      </View>

      <View style={styles.controls}>
        <Pressable onPress={() => setRollOpen(true)} hitSlop={12} style={styles.side}>
          <Text style={styles.sideText}>TODAY&apos;S{'\n'}ROLL ⇡</Text>
        </Pressable>
        <ShutterButton onFire={fire} disabled={busy || permission !== 'granted'} />
        <Pressable onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))} hitSlop={12} style={styles.side}>
          <Text style={[styles.sideText, { textAlign: 'right' }]}>FLIP{'\n'}⟲ {facing === 'back' ? 'REAR' : 'FRONT'}</Text>
        </Pressable>
      </View>

      {rollOpen && (
        <TodaysRoll
          onClose={() => setRollOpen(false)}
          onPick={(f) => {
            setRollOpen(false);
            onCaptured({ uri: f.uri, width: 0, height: 0, takenAt: f.takenAt, optics: {} });
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, backgroundColor: color.bodyBlack },
  hud: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 22, marginBottom: 12 },
  hudText: { ...type.micro, color: color.bodyInk },
  window: {
    marginHorizontal: 14,
    aspectRatio: 3 / 4,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  noCamera: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  barometer: { marginHorizontal: 14, marginTop: 14 },
  controls: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
  },
  side: { width: 80 },
  meter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginTop: 18,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: color.bodyHairline,
  },
  meterKey: { ...type.micro, color: color.bodyMuted },
  meterValue: { ...type.label, color: color.bodyInk },
  sideText: { ...type.micro, color: color.bodyInk, lineHeight: 14 },
});
