import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSession } from '../store/session';
import { flush } from './outbox';
import { syncNow } from './sync';

/**
 * Synchronisation en arrière-plan : tout au démarrage et au retour dans
 * l'app, la copie locale chaque minute, et l'envoi de la file toutes les 20 s.
 */
export default function OutboxRunner() {
  const { user } = useSession();
  const id = user?.status === 'ACTIVE' ? user.id : null;
  useEffect(() => {
    if (!id) return;
    const full = () => syncNow(id).catch(() => {});
    full();
    const sync = setInterval(full, 60000);
    const send = setInterval(() => flush(id).catch(() => {}), 20000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && full());
    return () => {
      clearInterval(sync);
      clearInterval(send);
      sub.remove();
    };
  }, [id]);
  return null;
}
