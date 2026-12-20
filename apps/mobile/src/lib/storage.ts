import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Secrets (tokens): Keychain/Keystore on native, localStorage on web. */
export const secure = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') return void globalThis.localStorage?.setItem(key, value);
    await SecureStore.setItemAsync(key, value);
  },
  async del(key: string): Promise<void> {
    if (Platform.OS === 'web') return void globalThis.localStorage?.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};

/** Non-sensitive preferences. */
export const prefs = {
  get: (key: string) => AsyncStorage.getItem(`@pandi/${key}`),
  set: (key: string, value: string) => AsyncStorage.setItem(`@pandi/${key}`, value),
  del: (key: string) => AsyncStorage.removeItem(`@pandi/${key}`),
};
