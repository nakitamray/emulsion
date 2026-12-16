import { Asset } from 'expo-asset';
import { AssetField, MediaType, Query, requestPermissionsAsync } from 'expo-media-library';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { color, type } from '../theme/tokens';

export interface RollFrame {
  uri: string;
  takenAt: number;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

async function loadToday(): Promise<RollFrame[] | 'denied'> {
  if (Platform.OS === 'web') {
    const uri = Asset.fromModule(require('../../assets/preview/scene.jpg')).uri;
    return Array.from({ length: 5 }, (_, i) => ({ uri, takenAt: Date.now() - i * 3_600_000 }));
  }
  const perm = await requestPermissionsAsync(false, ['photo']);
  if (!perm.granted) return 'denied';
  const assets = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
    .gte(AssetField.CREATION_TIME, startOfToday())
    .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
    .limit(36)
    .exe();
  return Promise.all(
    assets.map(async (a) => ({ uri: await a.getUri(), takenAt: (await a.getCreationTime()) ?? Date.now() })),
  );
}

const SPROCKETS = Array.from({ length: 9 });

function Sprockets() {
  return (
    <View style={styles.sprockets}>
      {SPROCKETS.map((_, i) => (
        <View key={i} style={styles.hole} />
      ))}
    </View>
  );
}

/**
 * Today's camera roll, laid out as a strip of 35mm film. Only photos taken
 * since midnight are offered: the ritual is about today.
 */
export function TodaysRoll({ onPick, onClose }: { onPick: (f: RollFrame) => void; onClose: () => void }) {
  const [frames, setFrames] = useState<RollFrame[] | 'denied' | null>(null);

  useEffect(() => {
    loadToday().then(setFrames).catch(() => setFrames([]));
  }, []);

  return (
    <Animated.View entering={SlideInDown.springify().damping(18)} exiting={SlideOutDown} style={styles.sheet}>
      <View style={styles.header}>
        <Text style={styles.title}>TODAY&apos;S ROLL</Text>
        <Pressable onPress={onClose} hitSlop={16}>
          <Text style={styles.title}>CLOSE ✕</Text>
        </Pressable>
      </View>

      {frames === null && <Text style={styles.empty}>WINDING…</Text>}
      {frames === 'denied' && <Text style={styles.empty}>ALLOW PHOTO ACCESS TO PULL A FRAME FROM TODAY.</Text>}
      {Array.isArray(frames) && frames.length === 0 && (
        <Text style={styles.empty}>NOTHING EXPOSED SINCE MIDNIGHT.</Text>
      )}

      {Array.isArray(frames) && frames.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {frames.map((f, i) => (
            <Animated.View key={`${f.uri}-${i}`} entering={FadeIn.delay(i * 50)} style={styles.cell}>
              <Sprockets />
              <Pressable onPress={() => onPick(f)} style={styles.frame}>
                <Image source={{ uri: f.uri }} style={styles.thumb} />
              </Pressable>
              <Sprockets />
              <Text style={styles.edge}>
                {String(i + 1).padStart(2, '0')}A ▸{' '}
                {new Date(f.takenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
              </Text>
            </Animated.View>
          ))}
        </ScrollView>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 16,
    paddingBottom: 36,
    backgroundColor: '#17130F',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: color.bodyHairline,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 14 },
  title: { ...type.label, color: color.bodyInk },
  empty: { ...type.micro, color: color.bodyMuted, paddingHorizontal: 20, paddingVertical: 40 },
  strip: { paddingHorizontal: 12, backgroundColor: '#24180F' },
  cell: { width: 112, paddingHorizontal: 4, paddingVertical: 2 },
  sprockets: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingVertical: 5 },
  hole: { width: 6, height: 8, borderRadius: 1.5, backgroundColor: '#0B0B0A' },
  frame: { height: 136, borderRadius: 2, overflow: 'hidden', backgroundColor: '#000' },
  thumb: { width: '100%', height: '100%' },
  edge: { ...type.micro, fontSize: 7, color: '#E0A55A', marginTop: 2, marginLeft: 4 },
});
