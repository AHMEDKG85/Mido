import { lazy, Suspense } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { resolveAppSurface } from './utils/appRoutes';

const Storefront = lazy(() => import('./shop/ShopApp').then((module) => ({ default: module.ShopApp })));
const Operations = lazy(() => import('./OperationsApp').then((module) => ({ default: module.OperationsApp })));
const PublicTracking = lazy(() =>
  import('./components/PublicTrackingPortal').then((module) => ({ default: module.PublicTrackingPortal }))
);
const StandaloneInventory = lazy(() =>
  import('./inventory/InventoryApp').then((module) => ({ default: module.InventoryApp }))
);

function AppSurface() {
  const surface = resolveAppSurface({
    pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  });
  return (
    <Suspense fallback={<div className="min-h-screen grid place-items-center text-sm text-slate-500">mido optics</div>}>
      {surface === 'storefront' ? (
        <Storefront />
      ) : surface === 'inventory' ? (
        <StandaloneInventory />
      ) : surface === 'operations' ? (
        <Operations />
      ) : (
        <PublicTracking />
      )}
    </Suspense>
  );
}

export default function App() {
  return <ErrorBoundary><AppSurface /></ErrorBoundary>;
}
