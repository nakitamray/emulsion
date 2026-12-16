import { Blur, Canvas, Group, LinearGradient, Rect, RoundedRect, vec } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  getCameraPermission,
  requestCameraPermission,
  Viewfinder,
  type CapturedFrame,
  type ViewfinderHandle,
} from '../../modules/emulsion-optics';
import { RingButton } from '../components/RingButton';
import { Roll } from '../components/Roll';
import { clock } from '../lib/library';
import { color, type } from '../theme/tokens';

interface Props {
  onCaptured: (frame: CapturedFrame) => void;
  onClose: () => void;
}

function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);
  return clock(now);
}

/** The four live colours as soft light streaks along the bottom of the frame. */
function Streaks({ colors, width }: { colors: string[]; width: number }) {
  const four = colors.length >= 4 ? colors.slice(0, 4) : null;
  const gap = 10;
  const w = (width - gap * 3) / 4;
  const H = 40;
  return (
    <View style={{ width, height: H }} pointerEvents="none">
      <Canvas style={{ width, height: H }}>
        {four ? (
          <>
            <Group opacity={0.9}>
              <Blur blur={9} />
              {four.map((c, i) => (
                <RoundedRect key={`g${i}`} x={i * (w + gap)} y={H / 2 - 5} width={w} height={10} r={5} color={c} />
              ))}
            </Group>
            {four.map((c, i) => (
              <RoundedRect key={i} x={i * (w + gap)} y={H / 2 - 1.5} width={w} height={3} r={1.5} color={c} />
            ))}
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Rect key={i} x={i * (w + gap)} y={H / 2 - 0.5} width={w} height={1} color={color.hair} />)
        )}
      </Canvas>
      {four && (
        <View style={styles.hexRow}>
          {four.map((c, i) => (
            <Text key={i} style={[styles.hex, { width: w + (i < 3 ? gap : 0) }]}>
              {c.toLowerCase().slice(1)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

export function ViewfinderScreen({ onCaptured, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const finder = useRef<ViewfinderHandle>(null);
  const [colors, setColors] = useState<string[]>([]);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [permission, setPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [rollOpen, setRollOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | string>('starting');
  const time = useClock();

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
    try {
      onCaptured(await finder.current.capture());
    } finally {
      setBusy(false);
    }
  }

  const message =
    permission === 'denied'
      ? 'camera access is off. turn it on in settings.'
      : permission === 'unknown' || cameraState === 'starting'
        ? ''
        : cameraState !== 'ready'
          ? `camera unavailable · ${cameraState.toLowerCase()}`
          : '';

  return (
    <View style={styles.body}>
      {permission === 'granted' && (
        <Viewfinder
          ref={finder}
          style={StyleSheet.absoluteFill}
          facing={facing}
          active={!rollOpen}
          onReady={() => setCameraState('ready')}
          onError={(e) => setCameraState(e.nativeEvent.message)}
          onPalette={(e) => setColors(e.nativeEvent.colors)}
        />
      )}
      {!!message && (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <Text style={[type.small, { opacity: 0.6, textAlign: 'center', paddingHorizontal: 40 }]}>{message}</Text>
        </View>
      )}

      {/* darken the top and bottom so the text and streaks sit on black */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Rect x={0} y={0} width={width} height={140}>
          <LinearGradient start={vec(0, 0)} end={vec(0, 140)} colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)']} />
        </Rect>
        <Rect x={0} y={height - 300} width={width} height={300}>
          <LinearGradient start={vec(0, height - 300)} end={vec(0, height)} colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.78)']} />
        </Rect>
      </Canvas>

      <View style={[styles.top, { paddingTop: insets.top + 14 }]}>
        <Pressable onPress={onClose} hitSlop={14}>
          <Text style={[type.small, { opacity: 0.7 }]}>close</Text>
        </Pressable>
        <Text style={[type.small, { opacity: 0.7 }]}>{time}</Text>
        <View style={{ width: 34 }} />
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 26 }]}>
        <Streaks colors={colors} width={width - 56} />
        <View style={styles.controls}>
          <Pressable onPress={() => setRollOpen(true)} hitSlop={14} style={styles.side}>
            <Text style={[type.small, { opacity: 0.75 }]}>roll</Text>
          </Pressable>
          <RingButton size={74} onPress={fire} disabled={busy || cameraState !== 'ready'} />
          <Pressable onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))} hitSlop={14} style={styles.side}>
            <Text style={[type.small, { opacity: 0.75, textAlign: 'right' }]}>flip</Text>
          </Pressable>
        </View>
      </View>

      {rollOpen && (
        <Roll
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
  body: { flex: 1, backgroundColor: color.black },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 24 },
  bottom: { position: 'absolute', left: 28, right: 28, bottom: 0 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26 },
  side: { width: 60 },
  hexRow: { position: 'absolute', top: 30, left: 0, flexDirection: 'row' },
  hex: { ...type.micro, opacity: 0.32 },
});
