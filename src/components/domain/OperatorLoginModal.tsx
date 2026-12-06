import React, { useState } from 'react';
import { Lock, Radar } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { Button } from '@/src/components/ui/Button';

export const OperatorLoginModal: React.FC = () => {
  const { apiMode, authRequired, authError, login } = useAeroStore();
  const [email, setEmail] = useState('operator@aerosentinel.ops');
  const [password, setPassword] = useState('AeroOps2026!');
  const [submitting, setSubmitting] = useState(false);

  if (apiMode !== 'api' || !authRequired) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch {
      // Error surfaced via authError
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="operator-signin-title"
      className="modal-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
    >
      <div className="modal-panel-enter w-full max-w-md rounded-2xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-700/80 shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-500">
            <Radar className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="operator-signin-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              AeroSentinel Dispatch Sign-In
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Authenticate to connect to the live REST &amp; Socket.IO operations backend
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
            >
              Operator Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {authError && (
            <p className="text-xs text-[#EB5757] bg-[#EB5757]/10 border border-[#EB5757]/30 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            <Lock className="w-3.5 h-3.5" />
            {submitting ? 'Authenticating...' : 'Sign In to Operations Desk'}
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Seeded local development credentials:
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setEmail('operator@aerosentinel.ops');
                setPassword('AeroOps2026!');
              }}
              className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
            >
              Operator Desk
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail('admin@aerosentinel.ops');
                setPassword('AeroAdmin2026!');
              }}
              className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#112046] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500 cursor-pointer"
            >
              Administrator Lead
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
