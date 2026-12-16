import AsyncStorage from '@react-native-async-storage/async-storage';

const AUTO_DEVELOP = 'emulsion.autoDevelop';

/** Whether new frames are developed in their film stock's look automatically. Off by default: label only. */
export async function getAutoDevelop(): Promise<boolean> {
  return (await AsyncStorage.getItem(AUTO_DEVELOP)) === '1';
}

export async function setAutoDevelop(on: boolean): Promise<void> {
  await AsyncStorage.setItem(AUTO_DEVELOP, on ? '1' : '0');
}
