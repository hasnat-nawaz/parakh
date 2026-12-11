import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Logo, SyntheticBanner } from '../../components/Layout';
import { Spinner } from '../../components/ui';
import { api, setAuth } from '../../lib/api';

export function Login() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/login', { body: { username, password } });
      setAuth(username.trim(), password);
      const next = params.get('next');
      nav(next && next.startsWith('/admin') ? next : '/admin', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
      <SyntheticBanner />
      <div className="mx-auto flex max-w-sm flex-col px-4 pt-20">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold">Shop login</h1>
        <p className="mt-1 text-sm text-zinc-500">Dukaan ka dashboard. Demo login: admin / admin123</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <div>
            <label className="field-label" htmlFor="u">
              Username
            </label>
            <input id="u" className="field" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </div>
          <div>
            <label className="field-label" htmlFor="p">
              Password
            </label>
            <input id="p" type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Log in
          </button>
        </form>
      </div>
    </div>
  );
}
