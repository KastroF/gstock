import { readJSON, writeJSON } from '../offline/storage';
import type { VoiceKind } from './types';

/** Notes dictées sans réseau : le texte (jamais le son) attend le retour du réseau. */
const KEY = 'gstock.voice.pending';
export type PendingNote = { id: string; kind: VoiceKind; text: string; at: string };

export const pendingNotes = async (kind: VoiceKind) => (await readJSON<PendingNote[]>(KEY, [])).filter((n) => n.kind === kind);

export async function keepNote(kind: VoiceKind, text: string) {
  const all = await readJSON<PendingNote[]>(KEY, []);
  all.push({ id: `${Date.now()}`, kind, text, at: new Date().toISOString() });
  await writeJSON(KEY, all.slice(-20));
}

export async function dropNote(id: string) {
  const all = await readJSON<PendingNote[]>(KEY, []);
  await writeJSON(KEY, all.filter((n) => n.id !== id));
}
