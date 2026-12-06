/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter } from 'react-router-dom';
import { AppShell } from '@/src/components/layout/AppShell';
import { AeroStoreProvider } from '@/src/hooks/useAeroStore';
import { AppRoutes } from '@/src/routes/AppRoutes';

export default function App() {
  return (
    <BrowserRouter>
      <AeroStoreProvider>
        <AppShell>
          <AppRoutes />
        </AppShell>
      </AeroStoreProvider>
    </BrowserRouter>
  );
}
