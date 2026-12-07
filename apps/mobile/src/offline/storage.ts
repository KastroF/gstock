import AsyncStorage from '@react-native-async-storage/async-storage';

export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  const v = (await AsyncStorage.getMany([key]))[key];
  if (!v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export const writeJSON = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value));
