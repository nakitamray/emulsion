import { View } from 'react-native';

import type { Volume } from '../lib/library';

export function VolumeScreen(_: { volumes: Volume[]; id: string; onClose: () => void; onCollected: () => void }) {
  return <View style={{ flex: 1, backgroundColor: '#15110D' }} />;
}
