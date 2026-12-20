import * as Location from 'expo-location';
import { Platform } from 'react-native';

import { api } from './api';

export interface Coords {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export async function locationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Location.getForegroundPermissionsAsync();
  return status;
}

/** Native location (GPS/network on Android, Geolocation API on web). Null if denied/unavailable. */
export async function getCurrentLocation(ask = true): Promise<Coords | null> {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted' && ask) status = (await Location.requestForegroundPermissionsAsync()).status;
    if (status !== 'granted') return null;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Platform.OS === 'web' ? Location.Accuracy.Balanced : Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), 12000)),
    ]);
    const p = pos ?? (await Location.getLastKnownPositionAsync());
    if (!p) return null;
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null };
  } catch {
    return null;
  }
}

/** Kids with "compartir ubicación" enabled report their position on app open (never in background). */
export async function reportLocation(): Promise<void> {
  const c = await getCurrentLocation(false);
  if (c) await api('/v1/me/location', { method: 'POST', body: c }).catch(() => {});
}

export const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
