import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n, { Language } from '../i18n';
import { api, bindTokenStore, patch, post, Tokens } from '../api/client';

export type User = {
  id: string;
  fullName: string;
  phone: string;
  role: string;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';
  language: Language;
};

export type Structure = {
  id: string;
  name: string;
  businessType: string;
  businessTypeOther?: string;
  district: string;
  city: string;
  description: string;
  status: 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  rejectionReason?: string;
  suspensionReason?: string;
  infoRequest: { message: string; requestedAt: string; answer?: string; answeredAt?: string } | null;
  settings?: { stockMode: 'REALTIME' | 'PERIODIC'; tables?: string[] };
  createdAt: string;
};

type SessionPayload = Tokens & { user: User; structure: Structure | null };

export type RegisterInput = {
  fullName: string;
  phone: string;
  password: string;
  business: {
    name: string;
    businessType: string;
    businessTypeOther?: string;
    district: string;
    city: string;
    description: string;
  };
};

type SessionContext = {
  ready: boolean;
  language: Language | null;
  user: User | null;
  structure: Structure | null;
  chooseLanguage: (l: Language) => Promise<void>;
  login: (phone: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  reload: () => Promise<void>;
  answerInfoRequest: (answer: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<SessionContext | null>(null);
const K = { tokens: 'gstock.tokens', language: 'gstock.language', profile: 'gstock.profile' };

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [language, setLanguage] = useState<Language | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [structure, setStructure] = useState<Structure | null>(null);
  const tokens = useRef<Tokens | null>(null);

  const clear = useCallback(async () => {
    tokens.current = null;
    setUser(null);
    setStructure(null);
    await AsyncStorage.removeMany([K.tokens, K.profile]);
  }, []);

  useEffect(() => {
    bindTokenStore({
      get: () => tokens.current,
      set: (t) => {
        tokens.current = t;
        AsyncStorage.setItem(K.tokens, JSON.stringify(t));
      },
      onExpired: () => {
        clear();
      },
    });
  }, [clear]);

  const apply = useCallback(async (p: { user: User; structure: Structure | null }) => {
    setUser(p.user);
    setStructure(p.structure);
    // Profil gardé localement : l'app s'ouvre sur le bon écran même sans réseau.
    await AsyncStorage.setItem(K.profile, JSON.stringify({ user: p.user, structure: p.structure }));
  }, []);

  const applySession = useCallback(
    async (s: SessionPayload) => {
      tokens.current = { accessToken: s.accessToken, refreshToken: s.refreshToken };
      await AsyncStorage.setItem(K.tokens, JSON.stringify(tokens.current));
      await apply(s);
    },
    [apply],
  );

  const reload = useCallback(async () => {
    if (!tokens.current) return;
    const me = await api<{ user: User; structure: Structure | null }>('/auth/me');
    await apply(me);
  }, [apply]);

  // Démarrage : langue, jetons et profil enregistrés, puis actualisation en ligne.
  useEffect(() => {
    (async () => {
      const stored = await AsyncStorage.getMany([K.language, K.tokens, K.profile]);
      const lang = stored[K.language];
      const tok = stored[K.tokens];
      const profile = stored[K.profile];
      if (lang === 'fr' || lang === 'ar') {
        setLanguage(lang);
        await i18n.changeLanguage(lang);
      }
      if (tok) tokens.current = JSON.parse(tok);
      if (profile) {
        const p = JSON.parse(profile);
        setUser(p.user);
        setStructure(p.structure);
      }
      setReady(true);
      reload().catch(() => {});
    })();
  }, [reload]);

  const chooseLanguage = useCallback(
    async (l: Language) => {
      setLanguage(l);
      await i18n.changeLanguage(l);
      await AsyncStorage.setItem(K.language, l);
      if (tokens.current) patch('/auth/me/language', { language: l }).catch(() => {});
    },
    [],
  );

  const value = useMemo<SessionContext>(
    () => ({
      ready,
      language,
      user,
      structure,
      chooseLanguage,
      reload,
      login: async (phone, password) => applySession(await post<SessionPayload>('/auth/login', { phone, password })),
      register: async (input) =>
        applySession(await post<SessionPayload>('/auth/register', { ...input, language: language || 'fr' })),
      answerInfoRequest: async (answer) => {
        const r = await patch<{ structure: Structure }>('/registration/me', { answer });
        setStructure(r.structure);
      },
      logout: async () => {
        post('/auth/logout', {}).catch(() => {});
        await clear();
      },
    }),
    [ready, language, user, structure, chooseLanguage, reload, applySession, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSession hors de SessionProvider');
  return ctx;
}
