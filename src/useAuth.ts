import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

/** Stands in for the user id when the app runs without Supabase and keeps data in this browser. */
const LOCAL_USER_ID = 'local';

/**
 * Tracks who is signed in and reports every change through `onUserChange`, which must be a stable
 * function. In the local mode any credentials open the schedule because there is nothing to protect.
 */
export function useAuth(onUserChange: (userId: string | null) => void) {
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      onUserChange(LOCAL_USER_ID);
      setIsAuthLoading(false);
      return;
    }

    let isMounted = true;
    function reportSession(session: { user: { id: string } } | null) {
      if (isMounted) {
        onUserChange(session?.user.id ?? null);
        setIsAuthLoading(false);
      }
    }

    supabase.auth.getSession()
      .then(({ data }) => reportSession(data.session))
      .catch(() => reportSession(null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => reportSession(session));

    return () => {
      isMounted = false;
      data.subscription.unsubscribe();
    };
  }, [onUserChange]);

  /** Returns the text to show when signing in failed, or `null`. */
  async function logIn(email: string, password: string) {
    if (!supabase) {
      onUserChange(LOCAL_USER_ID);
      return null;
    }

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) {
      return null;
    }

    return error.name === 'AuthRetryableFetchError'
      ? 'Нет связи с сервером. Проверь интернет и попробуй еще раз.'
      : 'Не удалось войти. Проверь email и пароль.';
  }

  /**
   * Returns the text to show when signing out failed, or `null`. Supabase keeps the stored session
   * after a network failure, so pretending to be signed out would leave the account open.
   */
  async function logOut() {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return 'Не удалось выйти. Проверь интернет и попробуй еще раз.';
      }
    }

    onUserChange(null);
    return null;
  }

  return { isAuthLoading, logIn, logOut };
}
