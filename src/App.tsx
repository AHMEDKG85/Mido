import { lazy, Suspense } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';

const Storefront = lazy(() => import('./shop/ShopApp').then((module) => ({ default: module.ShopApp })));
const Operations = lazy(() => import('./OperationsApp').then((module) => ({ default: module.OperationsApp })));
const StandaloneInventory = lazy(() =>
  import('./inventory/InventoryApp').then((module) => ({ default: module.InventoryApp }))
);

function AppSurface() {
  const path = window.location.pathname.replace(/^\/MidoOpticWeb(?=\/|$)/, '') || '/';
  const isStorefront =
    path === '/shop' ||
    path.startsWith('/shop/') ||
    path === '/shop-admin' ||
    path.startsWith('/shop-admin/');
  const isInventoryPortal =
    path === '/inventory' || path.startsWith('/inventory/');
  return (
    <Suspense fallback={<div className="min-h-screen grid place-items-center text-sm text-slate-500">mido optics</div>}>
      {isStorefront ? (
        <Storefront />
      ) : isInventoryPortal ? (
        <StandaloneInventory />
      ) : (
        <Operations />
      )}
    </Suspense>
  );
}

export default function App() {
  return <ErrorBoundary><AppSurface /></ErrorBoundary>;
}
