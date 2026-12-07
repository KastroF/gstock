import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Reconnaissance vocale du téléphone (gratuite, français et arabe).
 * Le module natif est chargé au premier usage seulement : sur iOS il demande
 * l'accès au micro à son chargement, pas au démarrage de l'app.
 */
let kit: any = null;
const load = () => {
  if (!kit) kit = require('react-native-speech-recognition-kit');
  return kit;
};

export class VoiceError extends Error {
  constructor(public reason: 'denied' | 'unavailable' | 'nothing') {
    super(reason);
  }
}

const TAGS: Record<string, string> = { fr: 'fr-FR', ar: 'ar-SA' };

async function ensurePermission() {
  if (Platform.OS !== 'android') return;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (r !== PermissionsAndroid.RESULTS.GRANTED) throw new VoiceError('denied');
}

export type Listening = { done: Promise<string>; stop: () => void };

/** Écoute une phrase ; `done` donne le texte final (le téléphone s'arrête seul au silence). */
export async function listen(lang: string, onPartial: (text: string) => void): Promise<Listening> {
  await ensurePermission();
  const k = load();
  if (!(await k.isRecognitionAvailable().catch(() => false))) throw new VoiceError('unavailable');
  await k.setRecognitionLanguage(TAGS[lang] || 'fr-FR').catch(() => undefined);

  let last = '';
  let settle: (text: string | Error) => void = () => undefined;
  const done = new Promise<string>((resolve, reject) => {
    let over = false;
    settle = (v) => {
      if (over) return;
      over = true;
      subs.forEach((s) => s.remove());
      clearTimeout(guard);
      if (v instanceof Error) reject(v);
      else if (!v.trim()) reject(new VoiceError('nothing'));
      else resolve(v.trim());
    };
  });
  const ev = k.speechRecogntionEvents;
  const subs = [
    k.addEventListener(ev.PARTIAL_RESULTS, (e: any) => {
      last = e?.value || last;
      onPartial(last);
    }),
    k.addEventListener(ev.RESULTS, (e: any) => settle(e?.value || last)),
    k.addEventListener(ev.ERROR, (e: any) => {
      const msg = String(e?.message || '').toLowerCase();
      if (msg.includes('permission')) settle(new VoiceError('denied'));
      else settle(last); // silence, rien compris… : on garde ce qui a été entendu
    }),
  ];
  // Au plus 60 secondes par note.
  const guard = setTimeout(() => stop(), 60_000);
  const stop = () => {
    k.stopListening().catch(() => undefined);
    // Si le téléphone ne renvoie pas de résultat final, on garde le dernier texte entendu.
    setTimeout(() => settle(last), 1500);
  };
  try {
    await k.startListening();
  } catch (e: any) {
    settle(new VoiceError(String(e?.code || e?.message).includes('PERMISSION') ? 'denied' : 'unavailable'));
  }
  return { done, stop };
}
