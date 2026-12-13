import React, { useEffect, useState } from 'react';
import { CustomerTrackView } from './CustomerTrackView';
import { parsePublicTrackingTarget, PublicTrackingTarget } from '../utils/appRoutes';

function readCurrentTarget(): PublicTrackingTarget {
  if (typeof window === 'undefined') {
    return { mode: 'customer', token: null, hasExplicitToken: false };
  }
  return parsePublicTrackingTarget({
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  });
}

/**
 * Public tracking entry point.
 * The old standalone lookup/landing screen has been removed.
 * Valid customer/repair tracking links still open their tracking result.
 * Requests without a valid token are redirected to the online storefront.
 */
export const PublicTrackingPortal: React.FC = () => {
  const [target, setTarget] = useState<PublicTrackingTarget>(readCurrentTarget);

  useEffect(() => {
    const syncFromLocation = () => setTarget(readCurrentTarget());
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('popstate', syncFromLocation);
    return () => {
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, []);

  useEffect(() => {
    if (!target.token) {
      const destination = `/shop${window.location.search}`;
      if (window.location.pathname !== '/shop') {
        window.location.replace(destination);
      }
    }
  }, [target.token]);

  const handleRetryLookup = () => {
    window.location.replace('/shop');
  };

  if (!target.token) {
    return null;
  }

  return (
    <CustomerTrackView
      token={target.token}
      mode={target.mode}
      allowAdminBack={false}
      onRetryLookup={handleRetryLookup}
    />
  );
};
