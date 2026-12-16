import { StyleSheet, View } from 'react-native';

/** Hairline corner brackets, like the frame lines in a rangefinder. */
export function CropMarks({ color = 'rgba(255,255,255,0.85)', size = 18, inset = 12 }) {
  const base = { position: 'absolute' as const, width: size, height: size, borderColor: color };
  const w = StyleSheet.hairlineWidth * 2;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[base, { top: inset, left: inset, borderTopWidth: w, borderLeftWidth: w }]} />
      <View style={[base, { top: inset, right: inset, borderTopWidth: w, borderRightWidth: w }]} />
      <View style={[base, { bottom: inset, left: inset, borderBottomWidth: w, borderLeftWidth: w }]} />
      <View style={[base, { bottom: inset, right: inset, borderBottomWidth: w, borderRightWidth: w }]} />
      {/* centre cross */}
      <View style={styles.centre}>
        <View style={{ position: 'absolute', backgroundColor: color, width: 12, height: w }} />
        <View style={{ position: 'absolute', backgroundColor: color, width: w, height: 12 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', opacity: 0.5 },
});
