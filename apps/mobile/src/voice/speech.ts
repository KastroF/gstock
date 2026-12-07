import { Platform } from 'react-native';
import { readJSON, writeJSON } from '../offline/storage';

/** Lecture à voix haute (synthèse vocale du téléphone), activable dans les paramètres. */
const KEY = 'gstock.voice.readout';
let enabled: boolean | null = null;

export async function readoutEnabled() {
  if (enabled === null) enabled = await readJSON<boolean>(KEY, true);
  return enabled;
}

export async function setReadout(v: boolean) {
  enabled = v;
  await writeJSON(KEY, v);
  if (!v) stopSpeaking();
}

let tts: any = null;
const load = () => {
  if (!tts) tts = require('@mhpdev/react-native-speech').default;
  return tts;
};

export async function say(text: string, lang: string) {
  if (!text || !(await readoutEnabled())) return;
  try {
    const s = load();
    await s.stop();
    await s.speakWithOptions(text, { language: lang === 'ar' ? 'ar-SA' : 'fr-FR', rate: Platform.OS === 'ios' ? 0.48 : 0.95 });
  } catch {
    // Pas de voix installée pour cette langue : on n'insiste pas.
  }
}

export function stopSpeaking() {
  try {
    load().stop();
  } catch {}
}

/** Montant à lire : chiffres simples, « francs » (la voix lit mal les séparateurs). */
export const spokenAmount = (n: number, lang: string) => `${Math.round(n)} ${lang === 'ar' ? 'فرنك' : 'francs'}`;
