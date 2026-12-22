import { useState } from 'react';
import { X } from 'lucide-react';
import type { AuthUser } from '../types/live.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed');
      }
      onAuthenticated(data.token, data.user);
      setPassword('');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (role: 'fan' | 'admin') => {
    setMode('login');
    setError(null);
    if (role === 'fan') {
      setEmail('fan@krikbuzz.live');
      setPassword('Fan@123');
    } else {
      setEmail('admin@krikbuzz.live');
      setPassword('Admin@123');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E1A15]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div className="w-full max-w-sm bg-white rounded-2xl border border-[#E2E6E3] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E6E3] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0E1A15]">
            {mode === 'login' ? 'Sign In' : 'Create Fan Account'}
          </h2>
          <button
            type="button"
            aria-label="Close sign in dialog"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#526059] hover:text-[#0E1A15] hover:bg-[#F5F6F4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex gap-1 p-1 rounded-lg bg-[#EBEEEC]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#0E1A15]' : 'text-[#526059]'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                mode === 'signup' ? 'bg-white text-[#0E1A15]' : 'text-[#526059]'
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fillDemo('fan')}
              className="flex-1 py-1.5 rounded-lg border border-[#E2E6E3] bg-[#F5F6F4] hover:bg-[#EBEEEC] text-xs font-medium text-[#0E1A15] cursor-pointer"
            >
              Demo Fan
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin')}
              className="flex-1 py-1.5 rounded-lg border border-[#E2E6E3] bg-[#F5F6F4] hover:bg-[#EBEEEC] text-xs font-medium text-[#0E1A15] cursor-pointer"
            >
              Demo Admin
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]"
            >
              {error}
            </p>
          )}

          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[#526059] mb-1">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[#526059] mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#526059] mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Log In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
