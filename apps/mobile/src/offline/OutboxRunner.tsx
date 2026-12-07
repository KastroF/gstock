import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSession } from '../store/session';
import { flush } from './outbox';

/** Renvoie la file d'attente : au démarrage, au retour dans l'app, puis toutes les 20 s. */
export default function OutboxRunner() {
  const { user } = useSession();
  const id = user?.status === 'ACTIVE' ? user.id : null;
  useEffect(() => {
    if (!id) return;
    const run = () => flush(id).catch(() => {});
    run();
    const timer = setInterval(run, 20000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [id]);
  return null;
}
