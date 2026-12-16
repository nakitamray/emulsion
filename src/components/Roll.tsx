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

const DAYS_BACK = 31;

function since() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime() - (DAYS_BACK - 1) * 86_400_000;
}

async function loadRoll(): Promise<RollFrame[] | 'denied'> {
  if (Platform.OS === 'web') {
    const uri = Asset.fromModule(require('../../assets/preview/scene.jpg')).uri;
    return Array.from({ length: 8 }, (_, i) => ({ uri, takenAt: Date.now() - i * 20 * 3_600_000 }));
  }
  const perm = await requestPermissionsAsync(false, ['photo']);
  if (!perm.granted) return 'denied';
  const assets = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
    .gte(AssetField.CREATION_TIME, since())
    .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
    .limit(120)
    .exe();
  return Promise.all(
    assets.map(async (a) => ({ uri: await a.getUri(), takenAt: (await a.getCreationTime()) ?? Date.now() })),
  );
}

function dayHeading(t: number) {
  const d = new Date(t);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase();
}

/**
 * Your camera roll from the last month. A photo goes on the day it was
 * taken, so this is also how to fill in days you missed.
 */
export function Roll({ onPick, onClose }: { onPick: (f: RollFrame) => void; onClose: () => void }) {
  const [frames, setFrames] = useState<RollFrame[] | 'denied' | null>(null);

  useEffect(() => {
    loadRoll().then(setFrames).catch(() => setFrames([]));
  }, []);

  const groups: { title: string; frames: RollFrame[] }[] = [];
  if (Array.isArray(frames)) {
    for (const f of frames) {
      const title = dayHeading(f.takenAt);
      const g = groups[groups.length - 1];
      if (g && g.title === title) g.frames.push(f);
      else groups.push({ title, frames: [f] });
    }
  }

  return (
    <Animated.View entering={SlideInDown.springify().damping(20)} exiting={SlideOutDown} style={styles.sheet}>
      <View style={styles.header}>
        <Text style={type.body}>roll</Text>
        <Pressable onPress={onClose} hitSlop={16}>
          <Text style={[type.small, { opacity: 0.6 }]}>close</Text>
        </Pressable>
      </View>

      {frames === null && <Text style={styles.empty}>loading</Text>}
      {frames === 'denied' && <Text style={styles.empty}>allow photo access to pick from your roll.</Text>}
      {Array.isArray(frames) && frames.length === 0 && <Text style={styles.empty}>no photos from the last month.</Text>}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {groups.map((g) => (
          <View key={g.title}>
            <Text style={styles.day}>{g.title}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
              {g.frames.map((f, i) => (
                <Animated.View key={`${f.uri}-${i}`} entering={FadeIn.delay(i * 40)}>
                  <Pressable onPress={() => onPick(f)} style={styles.frame}>
                    <Image source={{ uri: f.uri }} style={styles.thumb} />
                  </Pressable>
                </Animated.View>
              ))}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: '28%',
    paddingTop: 22,
    backgroundColor: color.black,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: color.hair,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 24, marginBottom: 6 },
  empty: { ...type.small, opacity: 0.42, paddingHorizontal: 24, paddingVertical: 40 },
  day: { ...type.micro, opacity: 0.42, paddingHorizontal: 24, marginTop: 18, marginBottom: 8 },
  strip: { paddingHorizontal: 20, gap: 6 },
  frame: { width: 92, height: 122, overflow: 'hidden', backgroundColor: '#0A0A0A' },
  thumb: { width: '100%', height: '100%' },
});
