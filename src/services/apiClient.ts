import { apiProvider } from './apiProvider';
import type { ApiMode } from './models';
import { mockProvider } from './mockProvider';

const envMode =
  (import.meta.env.VITE_API_MODE as string | undefined) ||
  (import.meta.env.REACT_APP_API_MODE as string | undefined) ||
  'mock';

export const ACTIVE_API_MODE: ApiMode = envMode === 'api' ? 'api' : 'mock';
console.log('[AeroSentinel] API mode:', ACTIVE_API_MODE);

export const apiClient = ACTIVE_API_MODE === 'api' ? apiProvider : mockProvider;
