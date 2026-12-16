import { Canvas, ColorMatrix, Group, Image as SkImage, LinearGradient, Rect, useImage, vec } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FILMS, finishMatrix } from '../color';
import { formatOptics } from '../lib/develop';
import { clock, dayLabel, type Entry } from '../lib/library';
import { Lines, vivid } from '../render/smear';
import { color, type } from '../theme/tokens';

interface Props {
  entries: Entry[];
  index: number;
  onBack: () => void;
  onDelete: (entry: Entry) => void;
}

/**
 * One photo, racked into focus: it fills the top of the screen and fades
 * into black, with one line of place and time, one of optics, and its four
 * colours. Swipe sideways for the rest of that day's photos.
 */
export function PhotoScreen({ entries, index, onBack, onDelete }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(index);
  const current = entries[page] ?? entries[0];
  const pager = useRef<ScrollViewInstance>(null);

  // contentOffset is iOS-only, so jump to the opened photo by hand.
  useEffect(() => {
    if (index > 0) requestAnimationFrame(() => pager.current?.scrollTo({ x: index * width, animated: false }));
  }, []);

  return (
    <View style={styles.root}>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {entries.map((e) => (
          <Page key={e.id} entry={e} onDelete={onDelete} />
        ))}
      </ScrollView>

      <View style={[styles.header, { paddingTop: insets.top + 18 }]} pointerEvents="box-none">
        <Pressable onPress={onBack} hitSlop={14}>
          <Text style={[type.body, styles.shadow]}>{current.owner.name}</Text>
        </Pressable>
        <Text style={[type.small, styles.shadow, { opacity: 0.8 }]}>
          {entries.length > 1 ? `${page + 1} / ${entries.length} · ` : ''}
          {dayLabel(current.date)}
        </Text>
      </View>
    </View>
  );
}

function Page({ entry, onDelete }: { entry: Entry; onDelete: (e: Entry) => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const img = useImage(entry.frame);
  const [confirm, setConfirm] = useState(false);
  const photoH = height * 0.64;

  const rect = img
    ? (() => {
        const s = Math.max(width / img.width(), photoH / img.height());
        return { x: (width - img.width() * s) / 2, y: (photoH - img.height() * s) / 2, w: img.width() * s, h: img.height() * s };
      })()
    : null;
  const stock = FILMS[entry.stockId];
  const matrix = finishMatrix(stock.matrix, entry.finish.strength, entry.finish.fade, entry.finish.warmth);
  const film = entry.finish.strength > 0 ? stock.label.toLowerCase() : `${stock.label.toLowerCase()} · label`;

  return (
    <View style={{ width, height }}>
      <Canvas style={{ width, height: photoH }}>
        {img && rect && (
          <Group>
            <SkImage image={img} x={rect.x} y={rect.y} width={rect.w} height={rect.h} fit="fill">
              <ColorMatrix matrix={matrix} />
            </SkImage>
          </Group>
        )}
        <Rect x={0} y={photoH * 0.55} width={width} height={photoH * 0.45}>
          <LinearGradient start={vec(0, photoH * 0.55)} end={vec(0, photoH)} colors={['rgba(0,0,0,0)', '#000']} />
        </Rect>
        <Rect x={0} y={0} width={width} height={120}>
          <LinearGradient start={vec(0, 0)} end={vec(0, 120)} colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)']} />
        </Rect>
      </Canvas>

      <Animated.View entering={FadeIn.delay(150).duration(500)} style={styles.info}>
        <Text style={type.title}>{[entry.place, clock(entry.takenAt)].filter(Boolean).join(', ')}</Text>
        <Text style={[type.small, { opacity: 0.42, marginTop: 6 }]}>{[film, formatOptics(entry.optics)].filter(Boolean).join(' · ')}</Text>
        <Lines colors={entry.swatches.map(vivid)} width={width - 56} style={{ marginTop: 22 }} />
        <View style={styles.hexes}>
          {entry.swatches.map((c, i) => (
            <Text key={i} style={[type.micro, { opacity: 0.26 }]}>
              {c.toLowerCase().slice(1)}
            </Text>
          ))}
        </View>
      </Animated.View>

      {entry.owner.self && (
        <Pressable
          onPress={() => (confirm ? onDelete(entry) : setConfirm(true))}
          hitSlop={14}
          style={[styles.remove, { bottom: insets.bottom + 26 }]}
        >
          <Text style={[type.small, { opacity: confirm ? 0.9 : 0.3 }]}>{confirm ? 'tap again to remove this day' : 'remove'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  header: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 24 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8 },
  info: { paddingHorizontal: 28, marginTop: -26 },
  hexes: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  remove: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
