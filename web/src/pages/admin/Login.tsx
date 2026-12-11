import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { Logo, btnLime, icon } from '../../components/brand';
import { SyntheticBanner } from '../../components/Layout';
import { api, getAuth, setAuth } from '../../lib/api';

const field = 'mt-2 w-full h-14 px-4 rounded-[0.625rem] border border-ink/40 bg-white text-lg outline-none transition-colors focus:border-ink focus:ring-1 focus:ring-ink';

export function Login() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const nextParam = params.get('next');
  const next = nextParam && nextParam.startsWith('/admin') ? nextParam : '/admin';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = username.trim().length > 0 && password.length > 0 && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/login', { body: { username: username.trim(), password } });
      setAuth(username.trim(), password);
      nav(next, { replace: true });
    } catch (err) {
      setError((err as Error).message || 'Could not log in.');
      setBusy(false);
    }
  }

  if (getAuth()) return <Navigate to={next} replace />;
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <SyntheticBanner />
      <header className="flex h-[4.5rem] items-center justify-between px-5 lg:px-10">
        <Link to="/" aria-label="Parakh home">
          <Logo />
        </Link>
        <Link to="/" aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full transition-colors hover:bg-ink/6">
          <X {...icon} />
        </Link>
      </header>
      <main className="fade-in grid flex-1 place-items-center px-5 pb-16">
        <form onSubmit={submit} className="w-full max-w-[27.5rem]">
          <h1 className="wd text-center text-[3.5rem] lg:text-[4.5rem]">Welcome back</h1>
          <p className="mt-4 text-center text-muted">Admin login for the Parakh shop</p>
          <label className="mt-10 block text-sm text-muted">
            Username
            <input
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
              }}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              className={field}
            />
          </label>
          <label className="mt-5 block text-sm text-muted">
            Password
            <input
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              type="password"
              autoComplete="current-password"
              className={`${field} ${error ? '!border-danger' : ''}`}
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 text-sm font-semibold text-danger">
              {error}
            </p>
          )}
          <button type="submit" disabled={!ok} className={`${btnLime} mt-8 w-full disabled:opacity-50 disabled:hover:bg-sulu`}>
            {busy ? 'Logging in' : 'Log in'}
          </button>
          <p className="mt-6 text-center text-sm text-faint">Demo login: admin / admin123</p>
        </form>
      </main>
    </div>
  );
}
