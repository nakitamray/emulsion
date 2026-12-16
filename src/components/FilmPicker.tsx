import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { FILM_ORDER, FILMS, type FilmStock, type FilmStockId } from '../color';
import { color, motion, type } from '../theme/tokens';

const CAN_W = 50;
const GAP = 10;

function Canister({ stock, selected, suggested, onPress }: { stock: FilmStock; selected: boolean; suggested: boolean; onPress: () => void }) {
  const lifted = useAnimatedStyle(() => ({
    transform: [{ translateY: withSpring(selected ? -10 : 0, motion.object) }, { scale: withSpring(selected ? 1.06 : 1, motion.object) }],
  }));
  const [first, ...rest] = stock.label.split(' ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={stock.label} accessibilityState={{ selected }}>
      <Animated.View style={[styles.can, lifted]}>
        <View style={styles.cap} />
        <View style={[styles.body, { backgroundColor: stock.can.body }]}>
          <Text style={[styles.maker, { color: stock.can.ink }]} numberOfLines={1}>
            {stock.maker}
          </Text>
          <View style={[styles.band, { backgroundColor: stock.can.band }]}>
            <Text style={[styles.iso, { color: stock.can.body }]}>{stock.iso}</Text>
          </View>
          <Text style={[styles.name, { color: stock.can.ink }]} numberOfLines={2}>
            {first}
            {rest.length ? `\n${rest.join(' ')}` : ''}
          </Text>
        </View>
        <View style={styles.cap} />
      </Animated.View>
      <Text style={[styles.tag, { opacity: suggested ? 1 : 0 }]}>METER</Text>
    </Pressable>
  );
}

/** A row of film canisters. Tap one to load it; the meter's suggestion is tagged. */
export function FilmPicker({ value, suggested, onChange }: { value: FilmStockId; suggested: FilmStockId; onChange: (id: FilmStockId) => void }) {
  const scroller = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    const i = FILM_ORDER.indexOf(value);
    scroller.current?.scrollTo({ x: Math.max(0, i * (CAN_W + GAP) - 120), animated: true });
  }, [value]);

  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      decelerationRate="fast"
      snapToInterval={CAN_W + GAP}
    >
      {FILM_ORDER.map((id) => (
        <Canister
          key={id}
          stock={FILMS[id]}
          selected={id === value}
          suggested={id === suggested}
          onPress={() => {
            if (Platform.OS !== 'web') Haptics.selectionAsync();
            onChange(id);
          }}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 22, paddingTop: 14, gap: GAP, alignItems: 'flex-end' },
  can: { width: CAN_W, alignItems: 'center' },
  cap: { width: CAN_W - 6, height: 5, backgroundColor: '#2A2826', borderRadius: 1.5 },
  body: {
    width: CAN_W,
    height: 70,
    borderRadius: 3,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  maker: { ...type.micro, fontSize: 5.5, letterSpacing: 0.6 },
  band: { alignSelf: 'stretch', paddingVertical: 2, alignItems: 'center' },
  iso: { fontFamily: 'IBMPlexMono_500Medium', fontSize: 11, letterSpacing: 0.5 },
  name: { ...type.micro, fontSize: 6, letterSpacing: 0.4, textAlign: 'center', lineHeight: 7.5 },
  tag: { ...type.micro, fontSize: 6.5, color: color.inkStamp, textAlign: 'center', marginTop: 5 },
});
