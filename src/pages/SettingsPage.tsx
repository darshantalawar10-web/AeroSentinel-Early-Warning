import React, { useState } from 'react';
import { CheckCircle2, Moon, RotateCcw, Server, Sun } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { AirportCode } from '@/src/services/models';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { SimulatedBadge } from '@/src/components/ui/StatusIndicators';

export const SettingsPage: React.FC = () => {
  const {
    theme,
    setTheme,
    apiMode,
    airports,
    selectedAirport,
    setSelectedAirport,
    resetSimulatedData,
    operator,
    authUser,
    authRequired,
    logout,
  } = useAeroStore();

  const [alertThreshold, setAlertThreshold] = useState<number>(65);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleReset = async () => {
    await resetSimulatedData();
    setResetMessage('Simulated session store restored to baseline JSON state.');
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure control center appearance, default hub scope, and API integration mode
        </p>
        <SimulatedBadge compact />
      </div>

      <PanelCard title="Appearance & Control Center Theme">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">Interface Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dark navy operations mode is recommended for low-light dispatch environments.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={theme === 'dark' ? 'primary' : 'secondary'}
              onClick={() => setTheme('dark')}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark Navy
            </Button>
            <Button
              size="sm"
              variant={theme === 'light' ? 'primary' : 'secondary'}
              onClick={() => setTheme('light')}
            >
              <Sun className="w-3.5 h-3.5" />
              Light Mode
            </Button>
          </div>
        </div>
      </PanelCard>

      <PanelCard title="Default Hub & Alert Thresholds">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-hub"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Active Airport Hub Scope
            </label>
            <select
              id="settings-hub"
              value={selectedAirport}
              onChange={(e) => setSelectedAirport(e.target.value as AirportCode)}
              className="w-full h-9 px-3 text-xs rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            >
              <option value="ALL">All Monitored Hubs</option>
              {airports.map((airport) => (
                <option key={airport.code} value={airport.code}>
                  {airport.code} · {airport.city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-threshold"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Early Warning Score Threshold:{' '}
              <span className="font-mono-tabular text-sky-600 dark:text-sky-400">
                {alertThreshold}
              </span>
            </label>
            <input
              id="settings-threshold"
              type="range"
              min={40}
              max={90}
              step={5}
              value={alertThreshold}
              onChange={(e) => setAlertThreshold(Number(e.target.value))}
              className="w-full accent-sky-500 mt-2 cursor-pointer"
            />
          </div>
        </div>
      </PanelCard>

      <PanelCard title="Backend Integration Configuration">
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Server className="w-4 h-4 text-sky-500" />
              <div>
                <p className="font-medium text-slate-900 dark:text-white">
                  Active Provider Mode: <span className="font-mono-tabular uppercase">{apiMode}</span>
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  Set <code className="font-mono-tabular">VITE_API_MODE=api</code> and{' '}
                  <code className="font-mono-tabular">VITE_API_BASE_URL</code> in{' '}
                  <code className="font-mono-tabular">.env</code> to connect to Node.js or FastAPI.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              <p className="font-medium text-slate-900 dark:text-white">
                Operator Session: {operator.name}
                {apiMode === 'api' && authUser ? ` (${authUser.role})` : ''}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                {operator.desk}
                {apiMode === 'api' && authUser ? ` · ${authUser.email}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {apiMode === 'api' && !authRequired && (
                <Button size="sm" variant="secondary" onClick={() => void logout()}>
                  Sign Out
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={handleReset}>
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Simulated Session Data
              </Button>
            </div>
          </div>

          {resetMessage && (
            <p className="text-xs text-[#27AE60] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              {resetMessage}
            </p>
          )}
        </div>
      </PanelCard>
    </div>
  );
};
