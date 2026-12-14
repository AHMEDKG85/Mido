import React from 'react';
import { InventoryStore } from './hooks/useInventoryStore';
import { InventoryShell } from './components/InventoryShell';

interface InventorySectionProps {
  store: InventoryStore;
  onToast: (msg: string) => void;
}

export const InventorySection: React.FC<InventorySectionProps> = ({ store, onToast }) => {
  return (
    <section aria-label="إدارة المخزون">
      <InventoryShell store={store} mode="embedded" onToast={onToast} />
    </section>
  );
};
