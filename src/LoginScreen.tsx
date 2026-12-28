import { type FormEvent, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { BrandName } from './BrandName';
import { CHARACTER_ARTWORK } from './characterArtwork';
import type { Theme } from './theme';
import { ThemeToggle } from './ThemeToggle';

/** Shown until the stored session has been read, so the login form does not flash for signed-in users. */
export function SessionCheckScreen() {
  return (
    <main className="app-shell login-shell">
      <section className="login-card" aria-label="Проверка сессии">
        <div className="login-copy">
          <BrandName />
          <h1>Проверяю доступ</h1>
        </div>
      </section>
    </main>
  );
}

export type LoginScreenProps = {
  theme: Theme;
  onToggleTheme: () => void;
  /** Resolves to the text of the problem, or to `null` after a successful login. */
  onLogIn: (email: string, password: string) => Promise<string | null>;
};

export function LoginScreen({ theme, onToggleTheme, onLogIn }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const character = CHARACTER_ARTWORK[theme];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      setError(await onLogIn(email, password));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app-shell login-shell">
      <ThemeToggle theme={theme} onToggle={onToggleTheme} className="login-theme-toggle" />
      <section className="login-card" aria-label="Вход в расписание">
        <div className="login-copy">
          <BrandName />
          <h1>Контракт ожидает подписи</h1>
        </div>

        <form className="login-form" onSubmit={submit}>
          <label>
            Email
            <input
              autoComplete="email"
              autoFocus
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            Пароль
            <input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="primary-button" disabled={isSubmitting}>
            <KeyRound size={17} />
            {isSubmitting ? 'Вхожу...' : 'Войти'}
          </button>
        </form>
      </section>

      <aside className="character-panel login-character" aria-label="Декоративный портрет Чжун Ли">
        <img src={character.src} alt={character.alt} />
      </aside>
    </main>
  );
}
