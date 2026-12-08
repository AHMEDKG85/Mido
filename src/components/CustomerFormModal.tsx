import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Crown,
  Glasses,
  KeyRound,
  Minus,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  CustomerProfile,
  CustomerRecord,
  FamilyGroup,
  FamilyRelationship,
  InvoiceGlassesItem,
  LensInventorySnapshot,
  PriceItem,
  USAGE_TYPE_LABELS,
  UsageType,
} from '../types/optics';
import { CustomerInput } from '../hooks/useOpticsStore';
import {
  DEFAULT_MAIN_BRANCH_ID,
  InvBranch,
  InvBranchStock,
  InvSaleLine,
  InvSaleLink,
  InvVariant,
} from '../inventory/types';
import { getBranchDisplayName, projectVariantsForBranch } from '../inventory/lib/branches';
import { buildSaleLinesFromVariantSelection } from '../inventory/lib/saleIntegration';
import { BarcodeScannerModal } from '../inventory/components/BarcodeScannerModal';
import { compressFramePhotoFile } from '../utils/image';
import {
  deriveTrackingCode,
  generateTrackingPin,
  sanitizeTrackingPin,
} from '../utils/trackingSync';
import {
  calculateAutoTotal,
  calculateRemaining,
  createEmptyGlassesItem,
  formatArabicDateTime,
  summarizeGlassesItems,
} from '../utils/optics';
import {
  formatFamilyRelationshipLabel,
  getFamilyMembersWithStats,
  hasRxTupleValues,
} from '../utils/family';
import { EyeLensStatusBadge } from './EyeLensStatusBadge';

interface GlassesDraftItem {
  id: string;
  frame: string;
  lens: string;
  framePrice: string;
  lensPrice: string;
  usageType: UsageType;
  rs: string;
  rc: string;
  ra: string;
  ls: string;
  lc: string;
  la: string;
  readingRs: string;
  readingRc: string;
  readingRa: string;
  readingLs: string;
  readingLc: string;
  readingLa: string;
  add: string;
  ipd: string;
  invVariantId?: string;
}

function draftFromInvoiceItem(item: InvoiceGlassesItem): GlassesDraftItem {
  return {
    id: item.id,
    frame: item.frame || '',
    lens: item.lens || '',
    framePrice: item.framePrice > 0 ? String(item.framePrice) : '',
    lensPrice: item.lensPrice > 0 ? String(item.lensPrice) : '',
    usageType: item.usageType || '',
    rs: item.r[0] === '-' ? '' : item.r[0],
    rc: item.r[1] === '-' ? '' : item.r[1],
    ra: item.r[2] === '-' ? '' : item.r[2],
    ls: item.l[0] === '-' ? '' : item.l[0],
    lc: item.l[1] === '-' ? '' : item.l[1],
    la: item.l[2] === '-' ? '' : item.l[2],
    readingRs: item.readingR && item.readingR[0] !== '-' ? item.readingR[0] : '',
    readingRc: item.readingR && item.readingR[1] !== '-' ? item.readingR[1] : '',
    readingRa: item.readingR && item.readingR[2] !== '-' ? item.readingR[2] : '',
    readingLs: item.readingL && item.readingL[0] !== '-' ? item.readingL[0] : '',
    readingLc: item.readingL && item.readingL[1] !== '-' ? item.readingL[1] : '',
    readingLa: item.readingL && item.readingL[2] !== '-' ? item.readingL[2] : '',
    add: item.add || '',
    ipd: item.ipd || '',
    invVariantId: item.invVariantId,
  };
}

function emptyDraft(usageType: UsageType = ''): GlassesDraftItem {
  const base = createEmptyGlassesItem(usageType);
  return draftFromInvoiceItem(base);
}

function sumDraftsTotal(drafts: GlassesDraftItem[], servicesTotal: number): number {
  const sumItems = drafts.reduce(
    (sum, d) => sum + calculateAutoTotal(d.framePrice, d.lensPrice),
    0
  );
  return Math.round((sumItems + Math.max(0, servicesTotal)) * 100) / 100;
}

interface CustomerFormModalProps {
  isOpen: boolean;
  editingCustomer: CustomerRecord | null;
  customerProfiles?: CustomerProfile[];
  families?: FamilyGroup[];
  allCustomers?: CustomerRecord[];
  preselectedProfile?: CustomerProfile | null;
  lensInventory: LensInventorySnapshot | null;
  priceItems: PriceItem[];
  inventoryVariants?: InvVariant[];
  branches?: InvBranch[];
  branchStock?: InvBranchStock[];
  defaultBranchId?: string;
  inventoryImages?: Map<string, string>;
  existingSaleLink?: InvSaleLink;
  initialInventoryVariant?: InvVariant | null;
  onOpenPriceList?: () => void;
  onOpenProfileModal?: (profileId: string) => void;
  onClose: () => void;
  onSave: (input: CustomerInput, inventoryLines?: InvSaleLine[], branchId?: string) => void;
  onToast: (msg: string) => void;
}

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  editingCustomer,
  customerProfiles = [],
  families = [],
  allCustomers = [],
  preselectedProfile = null,
  lensInventory,
  priceItems,
  inventoryVariants = [],
  branches = [],
  branchStock = [],
  defaultBranchId,
  inventoryImages,
  existingSaleLink,
  initialInventoryVariant,
  onOpenPriceList,
  onOpenProfileModal,
  onClose,
  onSave,
  onToast,
}) => {
  const activeBranches = useMemo(
    () =>
      branches
        .filter((b) => b.status === 'active')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [branches]
  );

  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [selectedFamilyRole, setSelectedFamilyRole] = useState<FamilyRelationship | ''>('');
  const [showFamilyMembersViewer, setShowFamilyMembersViewer] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [total, setTotal] = useState('');
  const [paid, setPaid] = useState('');
  const [photo, setPhoto] = useState('');
  const [birthday, setBirthday] = useState('');
  const [clockText, setClockText] = useState('');
  const [photoFromPriceList, setPhotoFromPriceList] = useState(false);
  const [trackingPin, setTrackingPin] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState(
    defaultBranchId || DEFAULT_MAIN_BRANCH_ID
  );
  const [selectedInvLines, setSelectedInvLines] = useState<Array<{ variant: InvVariant; qty: number }>>([]);
  const [invScannerOpen, setInvScannerOpen] = useState(false);
  const [servicesExtraTotal, setServicesExtraTotal] = useState(0);

  const [glassesDrafts, setGlassesDrafts] = useState<GlassesDraftItem[]>([emptyDraft()]);

  const branchProjectedVariants = useMemo(() => {
    if (activeBranches.length === 0) return inventoryVariants;
    return projectVariantsForBranch({
      variants: inventoryVariants,
      branchId: selectedBranchId || DEFAULT_MAIN_BRANCH_ID,
      branchStock,
    });
  }, [activeBranches.length, inventoryVariants, selectedBranchId, branchStock]);

  useEffect(() => {
    if (!isOpen) return;
    setPhotoFromPriceList(false);
    setInvScannerOpen(false);
    setShowFamilyMembersViewer(false);
    setServicesExtraTotal(0);
    setSelectedBranchId(
      existingSaleLink?.branchId ||
        defaultBranchId ||
        activeBranches[0]?.id ||
        DEFAULT_MAIN_BRANCH_ID
    );
    if (existingSaleLink && existingSaleLink.lines.length > 0) {
      const restored = existingSaleLink.lines
        .map((line) => {
          const found = inventoryVariants.find((v) => v.id === line.variantId);
          return found ? { variant: found, qty: line.qty } : null;
        })
        .filter((x): x is { variant: InvVariant; qty: number } => x !== null);
      setSelectedInvLines(restored);
    } else {
      setSelectedInvLines([]);
    }

    if (editingCustomer) {
      setSelectedProfileId(editingCustomer.customerProfileId || '');
      setSelectedFamilyId(editingCustomer.familyId || '');
      setSelectedFamilyRole(editingCustomer.familyRole || '');
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone);
      setTotal(String(editingCustomer.total));
      setPaid(String(editingCustomer.paid));
      setPhoto(editingCustomer.photo || '');
      setBirthday(editingCustomer.birthday || '');
      setTrackingPin(sanitizeTrackingPin(editingCustomer.trackingPin) || generateTrackingPin());
      setClockText(formatArabicDateTime(editingCustomer.date));

      if (editingCustomer.glassesItems && editingCustomer.glassesItems.length > 0) {
        setGlassesDrafts(editingCustomer.glassesItems.map(draftFromInvoiceItem));
      } else {
        setGlassesDrafts([
          draftFromInvoiceItem({
            id: `gl_${editingCustomer.id}_0`,
            frame: editingCustomer.frame,
            lens: editingCustomer.lens,
            framePrice: editingCustomer.framePrice || 0,
            lensPrice: editingCustomer.lensPrice || 0,
            usageType: editingCustomer.usageType || '',
            r: editingCustomer.r,
            l: editingCustomer.l,
            readingR: editingCustomer.readingR || null,
            readingL: editingCustomer.readingL || null,
            add: editingCustomer.add || '',
            ipd: editingCustomer.ipd || '',
          }),
        ]);
      }
      return;
    }

    // Creating new invoice
    if (preselectedProfile) {
      setSelectedProfileId(preselectedProfile.id);
      setSelectedFamilyId(preselectedProfile.familyId || '');
      setSelectedFamilyRole(preselectedProfile.familyRole || '');
      setName(preselectedProfile.name);
      setPhone(preselectedProfile.phone || '');
      setBirthday(preselectedProfile.birthday || '');
      const rx = preselectedProfile.defaultRx;
      const firstDraft = emptyDraft(rx?.usageType || '');
      if (rx) {
        firstDraft.rs = rx.r[0] === '-' ? '' : rx.r[0];
        firstDraft.rc = rx.r[1] === '-' ? '' : rx.r[1];
        firstDraft.ra = rx.r[2] === '-' ? '' : rx.r[2];
        firstDraft.ls = rx.l[0] === '-' ? '' : rx.l[0];
        firstDraft.lc = rx.l[1] === '-' ? '' : rx.l[1];
        firstDraft.la = rx.l[2] === '-' ? '' : rx.l[2];
        firstDraft.readingRs = rx.readingR && rx.readingR[0] !== '-' ? rx.readingR[0] : '';
        firstDraft.readingRc = rx.readingR && rx.readingR[1] !== '-' ? rx.readingR[1] : '';
        firstDraft.readingRa = rx.readingR && rx.readingR[2] !== '-' ? rx.readingR[2] : '';
        firstDraft.readingLs = rx.readingL && rx.readingL[0] !== '-' ? rx.readingL[0] : '';
        firstDraft.readingLc = rx.readingL && rx.readingL[1] !== '-' ? rx.readingL[1] : '';
        firstDraft.readingLa = rx.readingL && rx.readingL[2] !== '-' ? rx.readingL[2] : '';
        firstDraft.add = rx.add || '';
        firstDraft.ipd = rx.ipd || '';
      }
      setGlassesDrafts([firstDraft]);
    } else {
      setSelectedProfileId('');
      setSelectedFamilyId('');
      setSelectedFamilyRole('');
      setName('');
      setPhone('');
      setBirthday('');
      if (initialInventoryVariant) {
        const preLabel = `${initialInventoryVariant.modelName} (${initialInventoryVariant.colorName})`.slice(0, 120);
        const prePrice = Number(initialInventoryVariant.price) || 0;
        const prePriceStr = prePrice > 0 ? String(Math.round(prePrice * 100) / 100) : '';
        const preImgUrl =
          initialInventoryVariant.imageId && inventoryImages
            ? inventoryImages.get(initialInventoryVariant.imageId) || ''
            : '';
        const draft = emptyDraft();
        draft.frame = preLabel;
        draft.framePrice = prePriceStr;
        draft.invVariantId = initialInventoryVariant.id;
        setGlassesDrafts([draft]);
        setTotal(prePriceStr);
        setPhoto(preImgUrl);
        setPhotoFromPriceList(Boolean(preImgUrl));
        setSelectedInvLines([{ variant: initialInventoryVariant, qty: 1 }]);
      } else {
        setGlassesDrafts([emptyDraft()]);
        setTotal('');
        setPhoto('');
      }
    }

    if (preselectedProfile) {
      setTotal('');
      setPhoto('');
    }
    setPaid('');
    setTrackingPin(generateTrackingPin());

    const updateClock = () =>
      setClockText(
        new Date().toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'medium' })
      );
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, editingCustomer, preselectedProfile, initialInventoryVariant]);

  const linkedFamily = useMemo(() => {
    const resolvedFamId =
      selectedFamilyId ||
      customerProfiles.find((p) => p.id === selectedProfileId)?.familyId ||
      '';
    if (resolvedFamId) {
      const found = families.find((f) => f.id === resolvedFamId);
      if (found) return found;
    }
    if (selectedProfileId) {
      return families.find((f) => f.members.some((m) => m.customerId === selectedProfileId)) || null;
    }
    return null;
  }, [selectedFamilyId, selectedProfileId, customerProfiles, families]);

  const linkedFamilyMembers = useMemo(() => {
    if (!linkedFamily) return [];
    return getFamilyMembersWithStats(linkedFamily, customerProfiles, allCustomers);
  }, [linkedFamily, customerProfiles, allCustomers]);

  const currentRoleInFamily = useMemo(() => {
    if (selectedFamilyRole) return selectedFamilyRole;
    if (linkedFamily && selectedProfileId) {
      return linkedFamily.members.find((m) => m.customerId === selectedProfileId)?.role || '';
    }
    return '';
  }, [selectedFamilyRole, linkedFamily, selectedProfileId]);

  const framePriceItems = useMemo(
    () => priceItems.filter((item) => item.category === 'frame'),
    [priceItems]
  );
  const lensPriceItems = useMemo(
    () => priceItems.filter((item) => item.category === 'lens'),
    [priceItems]
  );
  const servicePriceItems = useMemo(
    () => priceItems.filter((item) => item.category === 'service'),
    [priceItems]
  );

  if (!isOpen) return null;

  const rest = calculateRemaining(Number(total) || 0, Number(paid) || 0);

  const syncTotalFromDrafts = (nextDrafts: GlassesDraftItem[], extraServices = servicesExtraTotal) => {
    const hasAnyPrice =
      extraServices > 0 ||
      nextDrafts.some((d) => d.framePrice.trim() !== '' || d.lensPrice.trim() !== '');
    if (!hasAnyPrice) {
      setTotal('');
    } else {
      setTotal(String(sumDraftsTotal(nextDrafts, extraServices)));
    }
  };

  const updateDraftAt = (index: number, patch: Partial<GlassesDraftItem>) => {
    setGlassesDrafts((prev) => {
      const next = prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
      if ('framePrice' in patch || 'lensPrice' in patch) {
        syncTotalFromDrafts(next);
      }
      return next;
    });
  };

  const handleSelectExistingProfile = (profileId: string) => {
    setSelectedProfileId(profileId);
    setShowFamilyMembersViewer(false);
    if (!profileId) {
      setSelectedFamilyId('');
      setSelectedFamilyRole('');
      setName('');
      setPhone('');
      setBirthday('');
      return;
    }
    const found = customerProfiles.find((p) => p.id === profileId);
    if (!found) return;
    setName(found.name);
    setPhone(found.phone || '');
    setBirthday(found.birthday || '');
    setSelectedFamilyId(found.familyId || '');
    setSelectedFamilyRole(found.familyRole || '');
    if (found.defaultRx) {
      const rx = found.defaultRx;
      setGlassesDrafts((prev) => {
        const first = { ...prev[0] };
        first.usageType = rx.usageType || first.usageType;
        first.rs = rx.r[0] === '-' ? '' : rx.r[0];
        first.rc = rx.r[1] === '-' ? '' : rx.r[1];
        first.ra = rx.r[2] === '-' ? '' : rx.r[2];
        first.ls = rx.l[0] === '-' ? '' : rx.l[0];
        first.lc = rx.l[1] === '-' ? '' : rx.l[1];
        first.la = rx.l[2] === '-' ? '' : rx.l[2];
        first.readingRs = rx.readingR && rx.readingR[0] !== '-' ? rx.readingR[0] : '';
        first.readingRc = rx.readingR && rx.readingR[1] !== '-' ? rx.readingR[1] : '';
        first.readingRa = rx.readingR && rx.readingR[2] !== '-' ? rx.readingR[2] : '';
        first.readingLs = rx.readingL && rx.readingL[0] !== '-' ? rx.readingL[0] : '';
        first.readingLc = rx.readingL && rx.readingL[1] !== '-' ? rx.readingL[1] : '';
        first.readingLa = rx.readingL && rx.readingL[2] !== '-' ? rx.readingL[2] : '';
        first.add = rx.add || '';
        first.ipd = rx.ipd || '';
        return [first, ...prev.slice(1)];
      });
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressFramePhotoFile(file);
      setPhoto(compressed);
      setPhotoFromPriceList(false);
    } catch {
      onToast('تعذر تحميل الصورة');
    } finally {
      e.target.value = '';
    }
  };

  const handlePickFrameFromPriceList = (idx: number, priceId: string) => {
    const picked = framePriceItems.find((item) => item.id === priceId);
    if (!picked) return;
    const nextPriceStr = String(picked.price);
    updateDraftAt(idx, { frame: picked.name, framePrice: nextPriceStr });
    if (picked.photo && idx === 0 && (!photo || photoFromPriceList)) {
      setPhoto(picked.photo);
      setPhotoFromPriceList(true);
      onToast('تم تحديد سعر الشمبر وصورته تلقائياً من قائمة الأسعار');
    } else {
      onToast('تم تحديد سعر الشمبر من قائمة الأسعار');
    }
  };

  const handleFrameNameChange = (idx: number, nextName: string) => {
    const normalized = nextName.trim().toLowerCase();
    const matched = normalized
      ? framePriceItems.find((item) => item.name.trim().toLowerCase() === normalized)
      : undefined;
    if (matched) {
      const nextPatch: Partial<GlassesDraftItem> = { frame: nextName };
      if (!glassesDrafts[idx]?.framePrice.trim()) {
        nextPatch.framePrice = String(matched.price);
      }
      updateDraftAt(idx, nextPatch);
      if (idx === 0 && matched.photo && (!photo || photoFromPriceList)) {
        setPhoto(matched.photo);
        setPhotoFromPriceList(true);
      }
    } else {
      updateDraftAt(idx, { frame: nextName });
    }
  };

  const handlePickLensFromPriceList = (idx: number, priceId: string) => {
    const picked = lensPriceItems.find((item) => item.id === priceId);
    if (!picked) return;
    updateDraftAt(idx, { lens: picked.name, lensPrice: String(picked.price) });
  };

  const handlePickServiceFromPriceList = (priceId: string) => {
    const picked = servicePriceItems.find((item) => item.id === priceId);
    if (!picked) return;
    const nextExtra = Math.round((servicesExtraTotal + picked.price) * 100) / 100;
    setServicesExtraTotal(nextExtra);
    setGlassesDrafts((prev) => {
      const first = prev[0];
      if (!first) return prev;
      const curLens = first.lens.trim();
      const nextLensText = curLens
        ? curLens.includes(picked.name)
          ? curLens
          : `${curLens} + ${picked.name}`.slice(0, 120)
        : picked.name;
      const next = [{ ...first, lens: nextLensText }, ...prev.slice(1)];
      syncTotalFromDrafts(next, nextExtra);
      return next;
    });
    onToast(`تمت إضافة «${picked.name}» (${picked.price} ج.م)`);
  };

  const applyInventorySelection = (nextLines: Array<{ variant: InvVariant; qty: number }>) => {
    setSelectedInvLines(nextLines);
    if (nextLines.length === 0) return;
    const summaryLabel = nextLines
      .map((s) => `${s.variant.modelName} (${s.variant.colorName})${s.qty > 1 ? ` ×${s.qty}` : ''}`)
      .join(' + ')
      .slice(0, 120);
    const sumPrice = nextLines.reduce((acc, s) => acc + (Number(s.variant.price) || 0) * s.qty, 0);
    updateDraftAt(0, {
      frame: summaryLabel,
      ...(sumPrice > 0 ? { framePrice: String(Math.round(sumPrice * 100) / 100) } : {}),
      invVariantId: nextLines[0]?.variant.id,
    });
    const firstImgId = nextLines[0]?.variant.imageId;
    const firstImgUrl = firstImgId && inventoryImages ? inventoryImages.get(firstImgId) : undefined;
    if (firstImgUrl && (!photo || photoFromPriceList)) {
      setPhoto(firstImgUrl);
      setPhotoFromPriceList(true);
    }
  };

  const handleAddInventoryVariant = (variantId: string) => {
    if (!variantId) return;
    const v =
      branchProjectedVariants.find((item) => item.id === variantId) ||
      inventoryVariants.find((item) => item.id === variantId);
    if (!v) return;
    const existing = selectedInvLines.find((s) => s.variant.id === v.id);
    const next = existing
      ? selectedInvLines.map((s) => (s.variant.id === v.id ? { ...s, qty: s.qty + 1 } : s))
      : [...selectedInvLines, { variant: v, qty: 1 }];
    applyInventorySelection(next);
    onToast(`تم ربط الشمبر من المخزون: ${v.modelName} (${v.colorName})`);
  };

  const handleInventoryBarcodeDetected = (code: string) => {
    setInvScannerOpen(false);
    const clean = code.trim().toUpperCase();
    const matched = branchProjectedVariants.find(
      (v) => v.barcode.toUpperCase() === clean || v.sku.toUpperCase() === clean
    );
    if (!matched) {
      onToast(`لا يوجد شمبر نشط في المخزون بهذا الباركود: ${clean}`);
      return;
    }
    handleAddInventoryVariant(matched.id);
  };

  const handleAddGlassesItem = () => {
    if (glassesDrafts.length >= 15) {
      onToast('الحد الأقصى 15 نظارة في الفاتورة الواحدة');
      return;
    }
    setGlassesDrafts((prev) => [...prev, emptyDraft()]);
  };

  const handleRemoveGlassesItem = (idx: number) => {
    if (glassesDrafts.length <= 1) return;
    setGlassesDrafts((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      syncTotalFromDrafts(next);
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      onToast('اكتب اسم العميل أولاً');
      return;
    }

    const builtItems: InvoiceGlassesItem[] = glassesDrafts.map((d) => {
      const showReading = d.usageType === 'distance_reading';
      const rTuple: [string, string, string] = [
        d.rs.trim() || '-',
        d.rc.trim() || '-',
        d.ra.trim() || '-',
      ];
      const lTuple: [string, string, string] = [
        d.ls.trim() || '-',
        d.lc.trim() || '-',
        d.la.trim() || '-',
      ];
      const readingRTuple: [string, string, string] | null = showReading
        ? [d.readingRs.trim() || '-', d.readingRc.trim() || '-', d.readingRa.trim() || '-']
        : null;
      const readingLTuple: [string, string, string] | null = showReading
        ? [d.readingLs.trim() || '-', d.readingLc.trim() || '-', d.readingLa.trim() || '-']
        : null;
      const hasReadR = readingRTuple && hasRxTupleValues(readingRTuple);
      const hasReadL = readingLTuple && hasRxTupleValues(readingLTuple);

      return {
        id: d.id,
        frame: d.frame.trim().slice(0, 120),
        lens: d.lens.trim().slice(0, 120),
        framePrice: Math.max(0, Number(d.framePrice) || 0),
        lensPrice: Math.max(0, Number(d.lensPrice) || 0),
        usageType: d.usageType,
        r: rTuple,
        l: lTuple,
        readingR: hasReadR ? readingRTuple : null,
        readingL: hasReadL ? readingLTuple : null,
        ...(d.add.trim() ? { add: d.add.trim().slice(0, 16) } : {}),
        ...(d.ipd.trim() ? { ipd: d.ipd.trim().slice(0, 16) } : {}),
        ...(d.invVariantId ? { invVariantId: d.invVariantId } : {}),
      };
    });

    const summary = summarizeGlassesItems(builtItems);
    const totalLensWithServices =
      Math.round((summary.lensPrice + Math.max(0, servicesExtraTotal)) * 100) / 100;

    const saleLines =
      selectedInvLines.length > 0 || existingSaleLink?.state === 'pending'
        ? buildSaleLinesFromVariantSelection(selectedInvLines)
        : undefined;

    onSave(
      {
        id: editingCustomer?.id,
        name: trimmedName,
        phone: phone.trim(),
        frame: summary.frame,
        lens: summary.lens,
        framePrice: summary.framePrice,
        lensPrice: totalLensWithServices,
        total: Math.max(0, Number(total) || 0),
        paid: Math.max(0, Number(paid) || 0),
        photo,
        r: summary.r,
        l: summary.l,
        readingR: summary.readingR,
        readingL: summary.readingL,
        glassesItems: builtItems,
        customerProfileId: selectedProfileId || editingCustomer?.customerProfileId,
        familyId: linkedFamily?.id || selectedFamilyId || editingCustomer?.familyId,
        familyRole: currentRoleInFamily || editingCustomer?.familyRole,
        add: summary.add,
        ipd: summary.ipd,
        birthday: birthday.trim(),
        usageType: summary.usageType,
        trackingPin: sanitizeTrackingPin(trackingPin) || generateTrackingPin(),
        pickupDate: editingCustomer?.pickupDate || '',
      },
      saleLines,
      selectedBranchId
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[93vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-gradient-to-br from-[#e8cf8b] via-[#c9a24b] to-[#a8832f] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Glasses className="w-7 h-7 shrink-0" />
            <div className="min-w-0">
              <h2 id="customer-modal-title" className="text-lg font-extrabold truncate">
                {editingCustomer ? 'تعديل فاتورة العميل' : 'إنشاء فاتورة / عميل جديد'}
              </h2>
              <p className="text-xs opacity-90 flex items-center gap-1.5 mt-0.5 truncate">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{clockText}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/20 hover:bg-white/30 text-white grid place-items-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {/* Existing Individual Customer Picker (only for new invoice) */}
          {!editingCustomer && customerProfiles.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042]/65 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="invoice-existing-profile"
                  className="text-xs font-extrabold text-[#1b3042] dark:text-[#e8cf8b] flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5 text-[#c9a24b]" />
                  <span>اختيار عميل مسجل (أو اتركه لعميل جديد)</span>
                </label>
                {selectedProfileId && (
                  <button
                    type="button"
                    onClick={() => handleSelectExistingProfile('')}
                    className="text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] underline cursor-pointer"
                  >
                    عميل جديد
                  </button>
                )}
              </div>
              <select
                id="invoice-existing-profile"
                value={selectedProfileId}
                onChange={(e) => handleSelectExistingProfile(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs font-semibold focus:outline-none focus:border-[#c9a24b]"
              >
                <option value="">— عميل جديد غير مسجل —</option>
                {customerProfiles.map((p) => {
                  const fam = p.familyId ? families.find((f) => f.id === p.familyId) : null;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.phone ? ` · ${p.phone}` : ''}
                      {fam ? ` (${fam.name})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Linked Family Info Card (stays strictly assigned to the selected individual) */}
          {linkedFamily && (
            <div className="rounded-2xl border border-[#c9a24b]/60 bg-[#fbf6ea] dark:bg-[#1a2936] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Users className="w-4 h-4 text-[#c9a24b] shrink-0" />
                    <span className="text-xs font-extrabold text-[#8f6c1e] dark:text-[#e8cf8b]">
                      مرتبط بالعائلة: {linkedFamily.name}
                    </span>
                    {currentRoleInFamily && (
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#0d1722] border border-[#c9a24b]/40 text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b]">
                        {formatFamilyRelationshipLabel(currentRoleInFamily)}
                      </span>
                    )}
                    {linkedFamily.primaryCustomerId === selectedProfileId && (
                      <span className="px-2 py-0.5 rounded-md bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-[10px] font-bold inline-flex items-center gap-1">
                        <Crown className="w-3 h-3" />
                        <span>الأساسي</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    هذه الفاتورة مسجّلة باسم <strong>{name || 'العميل المحدد'}</strong> فقط دون دمجها مع فواتير باقي أفراد العائلة.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowFamilyMembersViewer((v) => !v)}
                    className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#0d1722] border border-[#c9a24b]/60 text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] cursor-pointer"
                  >
                    {showFamilyMembersViewer
                      ? 'إخفاء أفراد العائلة'
                      : `عرض أفراد العائلة (${linkedFamilyMembers.length})`}
                  </button>
                  {selectedProfileId && onOpenProfileModal && (
                    <button
                      type="button"
                      onClick={() => onOpenProfileModal(selectedProfileId)}
                      className="min-h-[34px] px-2.5 rounded-xl bg-[#1b3042] text-white text-[11px] font-bold cursor-pointer"
                    >
                      سجل العائلة
                    </button>
                  )}
                </div>
              </div>

              {showFamilyMembersViewer && (
                <div className="rounded-xl bg-white dark:bg-[#0d1722] border border-slate-200 dark:border-slate-700 p-2.5 space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    أفراد العائلة الآخرون (للاطلاع فقط — الفاتورة تظل باسم العميل المختار):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {linkedFamilyMembers.map((m) => (
                      <div
                        key={m.profile.id}
                        className="rounded-lg border border-slate-100 dark:border-slate-800 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {m.profile.name} ({m.roleLabel})
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 font-mono-num">
                            {m.profile.phone || 'بدون هاتف'} · {m.finances.invoiceCount} فاتورة
                          </div>
                        </div>
                        {m.isPrimary && (
                          <Crown className="w-3.5 h-3.5 text-[#c9a24b] shrink-0" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Individual Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="cust-name"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mb-1"
              >
                <User className="w-3.5 h-3.5 text-[#c9a24b]" />
                <span>اسم العميل *</span>
              </label>
              <input
                id="cust-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm focus:outline-none focus:border-[#c9a24b]"
              />
            </div>

            <div>
              <label
                htmlFor="cust-phone"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mb-1"
              >
                <Phone className="w-3.5 h-3.5 text-[#c9a24b]" />
                <span>رقم الهاتف (لواتساب المتابعة)</span>
              </label>
              <input
                id="cust-phone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm text-right font-mono-num focus:outline-none focus:border-[#c9a24b]"
              />
            </div>

            <div className="sm:col-span-2 rounded-2xl border border-[#c9a24b]/45 bg-[#fbf6ea] dark:bg-[#1a2936] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-xs font-extrabold text-[#8f6c1e] dark:text-[#e8cf8b] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>بيانات التتبع وكلمة المرور (PIN)</span>
                </span>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {editingCustomer ? (
                    <>
                      <span>رمز التتبع: </span>
                      <span dir="ltr" className="font-mono-num font-bold text-[#8f6c1e] dark:text-[#e8cf8b]">
                        {deriveTrackingCode(editingCustomer)}
                      </span>
                    </>
                  ) : (
                    <span>رمز التتبع (MDO-XXXX) وكلمة المرور يُرسلان تلقائياً في الواتساب والفاتورة</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="cust-tracking-pin" className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  PIN:
                </label>
                <input
                  id="cust-tracking-pin"
                  type="text"
                  dir="ltr"
                  maxLength={12}
                  value={trackingPin}
                  onChange={(e) => setTrackingPin(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 12))}
                  placeholder="4 أرقام"
                  className="w-24 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-center font-mono-num text-sm font-extrabold tracking-widest focus:outline-none focus:border-[#c9a24b]"
                />
                <button
                  type="button"
                  onClick={() => setTrackingPin(generateTrackingPin())}
                  aria-label="توليد كلمة مرور جديدة"
                  title="توليد كلمة مرور جديدة"
                  className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] hover:border-[#c9a24b] text-xs font-bold text-[#8f6c1e] dark:text-[#e8cf8b] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>توليد</span>
                </button>
              </div>
            </div>
          </div>

          {/* Glasses Builder (supports 1 or multiple glasses & mixed usage types in one invoice) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#1b3042] dark:text-[#e8cf8b] flex items-center gap-1.5">
                <Glasses className="w-4 h-4 text-[#c9a24b]" />
                <span>النظارات والمقاسات ({glassesDrafts.length})</span>
              </h3>
              <button
                type="button"
                onClick={handleAddGlassesItem}
                className="min-h-[36px] px-3 rounded-xl bg-[#e3f2fb] dark:bg-[#1b3042] hover:border-[#c9a24b] border border-[#c9a24b]/40 text-xs font-bold text-[#1b3042] dark:text-[#e8cf8b] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#c9a24b]" />
                <span>إضافة نظارة أخرى</span>
              </button>
            </div>

            {glassesDrafts.map((item, idx) => {
              const itemSubtotal = calculateAutoTotal(item.framePrice, item.lensPrice);
              const showReadingRx = item.usageType === 'distance_reading';
              return (
                <div
                  key={item.id}
                  data-testid={`glasses-item-${idx}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#0d1722]/55 p-3.5 space-y-3.5"
                >
                  {/* Glasses Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-xs font-extrabold">
                        نظارة #{idx + 1}
                      </span>
                      {item.usageType && (
                        <span className="text-xs font-bold text-[#8f6c1e] dark:text-[#e8cf8b]">
                          {USAGE_TYPE_LABELS[item.usageType]}
                        </span>
                      )}
                      {itemSubtotal > 0 && (
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                          · {itemSubtotal} ج.م
                        </span>
                      )}
                    </div>
                    {glassesDrafts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveGlassesItem(idx)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف النظارة</span>
                      </button>
                    )}
                  </div>

                  {/* Frame + Lens + Prices */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div>
                        <label
                          htmlFor={idx === 0 ? 'cust-frame' : `cust-frame-${idx}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                        >
                          نوع الشمبر
                        </label>
                        <input
                          id={idx === 0 ? 'cust-frame' : `cust-frame-${idx}`}
                          list={framePriceItems.length > 0 ? 'saved-frames-datalist' : undefined}
                          value={item.frame}
                          onChange={(e) => handleFrameNameChange(idx, e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm focus:outline-none focus:border-[#c9a24b]"
                        />
                        {framePriceItems.length > 0 && (
                          <select
                            aria-label={`اختيار شمبر من قائمة الأسعار لنظارة ${idx + 1}`}
                            value=""
                            onChange={(e) => handlePickFrameFromPriceList(idx, e.target.value)}
                            className="mt-1.5 w-full min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#e3f2fb]/70 dark:bg-[#1b3042] text-xs font-semibold text-[#8f6c1e] dark:text-[#e8cf8b] focus:outline-none focus:border-[#c9a24b]"
                          >
                            <option value="">— اختر شمبر من قائمة الأسعار —</option>
                            {framePriceItems.map((pi) => (
                              <option key={pi.id} value={pi.id}>
                                {pi.name} ({pi.price} ج.م){pi.photo ? ' · بصورة' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={idx === 0 ? 'cust-frame-price' : `cust-frame-price-${idx}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                        >
                          سعر الشمبر (جنيه)
                        </label>
                        <input
                          id={idx === 0 ? 'cust-frame-price' : `cust-frame-price-${idx}`}
                          type="number"
                          min="0"
                          step="any"
                          value={item.framePrice}
                          onChange={(e) => updateDraftAt(idx, { framePrice: e.target.value })}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm tabular-nums focus:outline-none focus:border-[#c9a24b]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <label
                          htmlFor={idx === 0 ? 'cust-lens' : `cust-lens-${idx}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                        >
                          نوع العدسات
                        </label>
                        <input
                          id={idx === 0 ? 'cust-lens' : `cust-lens-${idx}`}
                          value={item.lens}
                          onChange={(e) => updateDraftAt(idx, { lens: e.target.value })}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm focus:outline-none focus:border-[#c9a24b]"
                        />
                        {lensPriceItems.length > 0 && (
                          <select
                            aria-label={`اختيار عدسات من قائمة الأسعار لنظارة ${idx + 1}`}
                            value=""
                            onChange={(e) => handlePickLensFromPriceList(idx, e.target.value)}
                            className="mt-1.5 w-full min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#e3f2fb]/70 dark:bg-[#1b3042] text-xs font-semibold text-[#8f6c1e] dark:text-[#e8cf8b] focus:outline-none focus:border-[#c9a24b]"
                          >
                            <option value="">— اختر عدسات من قائمة الأسعار —</option>
                            {lensPriceItems.map((pi) => (
                              <option key={pi.id} value={pi.id}>
                                {pi.name} ({pi.price} ج.م)
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={idx === 0 ? 'cust-lens-price' : `cust-lens-price-${idx}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
                        >
                          سعر العدسات (جنيه)
                        </label>
                        <input
                          id={idx === 0 ? 'cust-lens-price' : `cust-lens-price-${idx}`}
                          type="number"
                          min="0"
                          step="any"
                          value={item.lensPrice}
                          onChange={(e) => updateDraftAt(idx, { lensPrice: e.target.value })}
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm tabular-nums focus:outline-none focus:border-[#c9a24b]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Inventory Link (for primary glasses item) */}
                  {idx === 0 && inventoryVariants.length > 0 && (
                    <div className="rounded-xl border border-[#c9a24b]/50 bg-[#fbf6ea] dark:bg-[#1a2936] p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] inline-flex items-center gap-1">
                          <Package className="w-3.5 h-3.5" />
                          <span>ربط شمبر من المخزون (اختياري)</span>
                        </span>
                        {existingSaleLink?.state !== 'deducted' && (
                          <button
                            type="button"
                            onClick={() => setInvScannerOpen(true)}
                            className="text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] inline-flex items-center gap-1 cursor-pointer hover:underline"
                          >
                            <Camera className="w-3 h-3" />
                            <span>مسح باركود</span>
                          </button>
                        )}
                      </div>
                      {activeBranches.length > 1 && (
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor="cust-inv-branch"
                            className="text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] whitespace-nowrap"
                          >
                            الفرع:
                          </label>
                          <select
                            id="cust-inv-branch"
                            aria-label="فرع الخصم من المخزون"
                            value={selectedBranchId}
                            disabled={existingSaleLink?.state === 'deducted'}
                            onChange={(e) => setSelectedBranchId(e.target.value)}
                            className="flex-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs font-semibold disabled:opacity-60"
                          >
                            {activeBranches.map((b) => (
                              <option key={b.id} value={b.id}>
                                [{b.code}] {getBranchDisplayName(b, 'ar')}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {existingSaleLink?.state === 'deducted' ? (
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          تم خصم الشمبر المرتبط من المخزون عند التسليم ({existingSaleLink.lines.map((l) => `${l.modelName} ${l.colorName} ×${l.qty}`).join(' · ')})
                        </p>
                      ) : existingSaleLink?.state === 'cancelled' ? (
                        <p className="text-[11px] font-semibold text-slate-500">
                          تم إلغاء ربط المخزون لهذه الفاتورة واسترجاع الكمية.
                        </p>
                      ) : (
                        <>
                          <select
                            aria-label="اختيار شمبر من المخزون"
                            value=""
                            onChange={(e) => handleAddInventoryVariant(e.target.value)}
                            className="w-full min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs font-semibold"
                          >
                            <option value="">— اختر شمبر/لون من المخزون للخصم عند التسليم —</option>
                            {branchProjectedVariants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.modelName} · {v.colorName} ({v.sku} · متوفر {v.qty} · {v.price} ج.م)
                              </option>
                            ))}
                          </select>
                          {selectedInvLines.length > 0 && (
                            <div className="space-y-1">
                              {selectedInvLines.map((sel) => (
                                <div
                                  key={sel.variant.id}
                                  className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-[#0d1722] rounded-lg px-2 py-1 border border-slate-200 dark:border-slate-700"
                                >
                                  <span className="font-bold truncate">
                                    {sel.variant.modelName} · {sel.variant.colorName}
                                  </span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      aria-label={`إنقاص كمية ${sel.variant.modelName} ${sel.variant.colorName}`}
                                      onClick={() =>
                                        applyInventorySelection(
                                          selectedInvLines
                                            .map((s) =>
                                              s.variant.id === sel.variant.id
                                                ? { ...s, qty: s.qty - 1 }
                                                : s
                                            )
                                            .filter((s) => s.qty > 0)
                                        )
                                      }
                                      className="w-5 h-5 rounded border border-slate-200 dark:border-slate-700 grid place-items-center cursor-pointer"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="font-bold tabular-nums px-1">{sel.qty}</span>
                                    <button
                                      type="button"
                                      aria-label={`زيادة كمية ${sel.variant.modelName} ${sel.variant.colorName}`}
                                      onClick={() =>
                                        applyInventorySelection(
                                          selectedInvLines.map((s) =>
                                            s.variant.id === sel.variant.id
                                              ? { ...s, qty: s.qty + 1 }
                                              : s
                                          )
                                        )
                                      }
                                      className="w-5 h-5 rounded border border-slate-200 dark:border-slate-700 grid place-items-center cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`إزالة ${sel.variant.modelName} ${sel.variant.colorName}`}
                                      onClick={() =>
                                        applyInventorySelection(
                                          selectedInvLines.filter(
                                            (s) => s.variant.id !== sel.variant.id
                                          )
                                        )
                                      }
                                      className="w-5 h-5 rounded text-rose-600 grid place-items-center cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* 3-Option Usage Selector */}
                  <div className="rounded-xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-700 p-3">
                    <span className="text-xs font-bold text-[#8f6c1e] dark:text-[#e8cf8b] block mb-2">
                      نوع النظارة / الاستخدام
                    </span>
                    <div
                      role="group"
                      aria-label={`نوع الاستخدام للنظارة ${idx + 1}`}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                    >
                      {(
                        [
                          { id: 'distance', label: 'مسافات' },
                          { id: 'reading', label: 'قراءة' },
                          { id: 'distance_reading', label: 'مسافات وقراءة' },
                        ] as const
                      ).map((option) => {
                        const active = item.usageType === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              updateDraftAt(idx, {
                                usageType: active ? '' : option.id,
                              })
                            }
                            className={`min-h-[40px] px-3 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              active
                                ? 'bg-gradient-to-br from-[#d9b65c] to-[#a8832f] border-[#a8832f] text-white shadow-sm'
                                : 'bg-[#f3f9fd] dark:bg-[#0d1722] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#c9a24b]'
                            }`}
                          >
                            {active && <Check className="w-4 h-4 shrink-0" />}
                            <span>{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary / Distance Prescription (R & L) */}
                  <div className="space-y-2.5">
                    {showReadingRx && (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-xs font-extrabold text-[#1b3042] dark:text-[#e8cf8b]">
                          مقاس المسافات (Distance)
                        </span>
                      </div>
                    )}

                    {/* Right Eye */}
                    <div className="rounded-xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-700 p-3">
                      <div className="flex items-center gap-2 mb-2 font-bold text-xs text-[#8f6c1e] dark:text-[#e8cf8b]">
                        <span className="w-5 h-5 rounded-full bg-[#c9a24b] text-white text-[11px] grid place-items-center">
                          R
                        </span>
                        <span>
                          {showReadingRx ? 'العين اليمين — مسافات' : 'العين اليمين'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2" dir="ltr">
                        {(
                          [
                            ['r-sph', 'SPH', item.rs, 'rs'],
                            ['r-cyl', 'CYL', item.rc, 'rc'],
                            ['r-axis', 'AXIS', item.ra, 'ra'],
                          ] as const
                        ).map(([suffix, lbl, val, field]) => {
                          const inputId = idx === 0 ? suffix : `${suffix}-${idx}`;
                          return (
                            <div key={inputId}>
                              <label
                                htmlFor={inputId}
                                className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                              >
                                {lbl}
                              </label>
                              <input
                                id={inputId}
                                value={val}
                                onChange={(e) => updateDraftAt(idx, { [field]: e.target.value })}
                                className="w-full min-h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#0d1722] text-center font-mono-num text-sm focus:outline-none focus:border-[#c9a24b]"
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-2">
                        <EyeLensStatusBadge
                          eye="R"
                          tuple={[item.rs.trim() || '-', item.rc.trim() || '-', item.ra.trim() || '-']}
                          inventory={lensInventory}
                        />
                      </div>
                    </div>

                    {/* Left Eye */}
                    <div className="rounded-xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-700 p-3">
                      <div className="flex items-center gap-2 mb-2 font-bold text-xs text-[#8f6c1e] dark:text-[#e8cf8b]">
                        <span className="w-5 h-5 rounded-full bg-[#c9a24b] text-white text-[11px] grid place-items-center">
                          L
                        </span>
                        <span>
                          {showReadingRx ? 'العين الشمال — مسافات' : 'العين الشمال'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2" dir="ltr">
                        {(
                          [
                            ['l-sph', 'SPH', item.ls, 'ls'],
                            ['l-cyl', 'CYL', item.lc, 'lc'],
                            ['l-axis', 'AXIS', item.la, 'la'],
                          ] as const
                        ).map(([suffix, lbl, val, field]) => {
                          const inputId = idx === 0 ? suffix : `${suffix}-${idx}`;
                          return (
                            <div key={inputId}>
                              <label
                                htmlFor={inputId}
                                className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                              >
                                {lbl}
                              </label>
                              <input
                                id={inputId}
                                value={val}
                                onChange={(e) => updateDraftAt(idx, { [field]: e.target.value })}
                                className="w-full min-h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#0d1722] text-center font-mono-num text-sm focus:outline-none focus:border-[#c9a24b]"
                              />
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2.5" dir="ltr">
                        <div className="w-24 sm:w-28">
                          <label
                            htmlFor={idx === 0 ? 'l-add' : `l-add-${idx}`}
                            className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                          >
                            ADD
                          </label>
                          <input
                            id={idx === 0 ? 'l-add' : `l-add-${idx}`}
                            maxLength={16}
                            placeholder="+0.00"
                            value={item.add}
                            onChange={(e) => updateDraftAt(idx, { add: e.target.value })}
                            className="w-full min-h-[36px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#0d1722] text-center font-mono-num text-xs focus:outline-none focus:border-[#c9a24b]"
                          />
                        </div>
                        <div className="w-24 sm:w-28">
                          <label
                            htmlFor={idx === 0 ? 'l-ipd' : `l-ipd-${idx}`}
                            className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                          >
                            IPD
                          </label>
                          <input
                            id={idx === 0 ? 'l-ipd' : `l-ipd-${idx}`}
                            maxLength={16}
                            placeholder="62"
                            value={item.ipd}
                            onChange={(e) => updateDraftAt(idx, { ipd: e.target.value })}
                            className="w-full min-h-[36px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#0d1722] text-center font-mono-num text-xs focus:outline-none focus:border-[#c9a24b]"
                          />
                        </div>
                      </div>

                      <div className="mt-2">
                        <EyeLensStatusBadge
                          eye="L"
                          tuple={[item.ls.trim() || '-', item.lc.trim() || '-', item.la.trim() || '-']}
                          inventory={lensInventory}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Separate Reading Prescription (shown when Distance + Reading is active) */}
                  {showReadingRx && (
                    <div
                      data-testid={`reading-rx-section-${idx}`}
                      className="rounded-2xl border border-[#c9a24b]/60 bg-[#fbf6ea] dark:bg-[#1a2936] p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#8f6c1e] dark:text-[#e8cf8b]">
                          مقاس القراءة (Reading — منفصل)
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          يُحفظ بشكل مستقل للعين اليمين والشمال
                        </span>
                      </div>

                      {/* Reading Right Eye */}
                      <div className="rounded-xl bg-white dark:bg-[#0d1722] border border-slate-200 dark:border-slate-700 p-2.5">
                        <div className="flex items-center gap-2 mb-2 font-bold text-xs text-[#8f6c1e] dark:text-[#e8cf8b]">
                          <span className="w-5 h-5 rounded-full bg-[#1b3042] text-[#e8cf8b] text-[11px] grid place-items-center">
                            R
                          </span>
                          <span>العين اليمين — قراءة</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2" dir="ltr">
                          {(
                            [
                              ['reading-r-sph', 'SPH', item.readingRs, 'readingRs'],
                              ['reading-r-cyl', 'CYL', item.readingRc, 'readingRc'],
                              ['reading-r-axis', 'AXIS', item.readingRa, 'readingRa'],
                            ] as const
                          ).map(([suffix, lbl, val, field]) => {
                            const inputId = idx === 0 ? suffix : `${suffix}-${idx}`;
                            return (
                              <div key={inputId}>
                                <label
                                  htmlFor={inputId}
                                  className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                                >
                                  {lbl}
                                </label>
                                <input
                                  id={inputId}
                                  value={val}
                                  onChange={(e) => updateDraftAt(idx, { [field]: e.target.value })}
                                  className="w-full min-h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#15232f] text-center font-mono-num text-sm focus:outline-none focus:border-[#c9a24b]"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-2">
                          <EyeLensStatusBadge
                            eye="R"
                            tuple={[
                              item.readingRs.trim() || '-',
                              item.readingRc.trim() || '-',
                              item.readingRa.trim() || '-',
                            ]}
                            inventory={lensInventory}
                          />
                        </div>
                      </div>

                      {/* Reading Left Eye */}
                      <div className="rounded-xl bg-white dark:bg-[#0d1722] border border-slate-200 dark:border-slate-700 p-2.5">
                        <div className="flex items-center gap-2 mb-2 font-bold text-xs text-[#8f6c1e] dark:text-[#e8cf8b]">
                          <span className="w-5 h-5 rounded-full bg-[#1b3042] text-[#e8cf8b] text-[11px] grid place-items-center">
                            L
                          </span>
                          <span>العين الشمال — قراءة</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2" dir="ltr">
                          {(
                            [
                              ['reading-l-sph', 'SPH', item.readingLs, 'readingLs'],
                              ['reading-l-cyl', 'CYL', item.readingLc, 'readingLc'],
                              ['reading-l-axis', 'AXIS', item.readingLa, 'readingLa'],
                            ] as const
                          ).map(([suffix, lbl, val, field]) => {
                            const inputId = idx === 0 ? suffix : `${suffix}-${idx}`;
                            return (
                              <div key={inputId}>
                                <label
                                  htmlFor={inputId}
                                  className="block text-center text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] mb-1"
                                >
                                  {lbl}
                                </label>
                                <input
                                  id={inputId}
                                  value={val}
                                  onChange={(e) => updateDraftAt(idx, { [field]: e.target.value })}
                                  className="w-full min-h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd]/50 dark:bg-[#15232f] text-center font-mono-num text-sm focus:outline-none focus:border-[#c9a24b]"
                                />
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-2">
                          <EyeLensStatusBadge
                            eye="L"
                            tuple={[
                              item.readingLs.trim() || '-',
                              item.readingLc.trim() || '-',
                              item.readingLa.trim() || '-',
                            ]}
                            inventory={lensInventory}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {framePriceItems.length > 0 && (
            <datalist id="saved-frames-datalist">
              {framePriceItems.map((pi) => (
                <option key={pi.id} value={pi.name} />
              ))}
            </datalist>
          )}

          {/* Optional Service & Price List Helper */}
          {servicePriceItems.length > 0 && (
            <div>
              <label
                htmlFor="cust-service-ref"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 mb-1"
              >
                <Tag className="w-3.5 h-3.5 text-[#c9a24b]" />
                <span>إضافة خدمة أو صيانة من قائمة الأسعار (اختياري)</span>
              </label>
              <select
                id="cust-service-ref"
                aria-label="إضافة خدمة من قائمة الأسعار"
                value=""
                onChange={(e) => handlePickServiceFromPriceList(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042] text-xs font-semibold text-[#8f6c1e] dark:text-[#e8cf8b] focus:outline-none focus:border-[#c9a24b]"
              >
                <option value="">— اختر خدمة لإضافتها تلقائياً إلى السعر —</option>
                {servicePriceItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} (+{item.price} ج.م)
                  </option>
                ))}
              </select>
            </div>
          )}

          {priceItems.length === 0 && onOpenPriceList && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042]/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
              <span>أضف أسعار الشمبرات والعدسات في «قائمة الأسعار» لاستخدامها كمرجع سريع هنا.</span>
              <button
                type="button"
                onClick={onOpenPriceList}
                className="font-bold text-[#8f6c1e] dark:text-[#e8cf8b] underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                فتح قائمة الأسعار
              </button>
            </div>
          )}

          {/* Financial Totals & Payment */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="cust-total"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                المبلغ الكلي (جنيه)
              </label>
              <input
                id="cust-total"
                type="number"
                min="0"
                step="any"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm font-bold tabular-nums focus:outline-none focus:border-[#c9a24b]"
              />
              {glassesDrafts.some((d) => d.framePrice.trim() !== '' || d.lensPrice.trim() !== '') && (
                <p className="text-[11px] text-[#8f6c1e] dark:text-[#e8cf8b] mt-1 tabular-nums">
                  يحسب تلقائياً من جميع النظارات والخدمات
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cust-paid"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                المبلغ المدفوع (جنيه)
              </label>
              <input
                id="cust-paid"
                type="number"
                min="0"
                step="any"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm tabular-nums focus:outline-none focus:border-[#c9a24b]"
              />
            </div>

            <div>
              <label
                htmlFor="cust-rest"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                الباقي
              </label>
              <input
                id="cust-rest"
                readOnly
                value={rest}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#e3f2fb] dark:bg-[#1b3042] text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          {/* Birthday & Frame Photo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <div>
              <label
                htmlFor="l-birthday"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                عيد الميلاد (اختياري)
              </label>
              <input
                id="l-birthday"
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm font-mono-num focus:outline-none focus:border-[#c9a24b]"
              />
            </div>

            <div>
              <label
                htmlFor="cust-photo"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1"
              >
                صورة الشمبر (اختياري)
              </label>
              <input
                id="cust-photo"
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoChange(e)}
                className="w-full text-xs file:ml-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#e3f2fb] dark:file:bg-[#1b3042] file:text-[#8f6c1e] dark:file:text-[#e8cf8b] file:font-semibold file:cursor-pointer"
              />
              {photo && (
                <div className="mt-2 relative inline-block">
                  <img
                    src={photo}
                    alt="معاينة الشمبر"
                    referrerPolicy="no-referrer"
                    className="max-h-32 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                  />
                  {photoFromPriceList && (
                    <p className="mt-1 text-[11px] font-semibold text-[#8f6c1e] dark:text-[#e8cf8b]">
                      صورة تلقائية من قائمة الأسعار
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto('');
                      setPhotoFromPriceList(false);
                    }}
                    className="mt-1 block text-xs text-rose-600 dark:text-rose-400 underline cursor-pointer"
                  >
                    إزالة الصورة
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] hover:from-[#e3c26e] hover:to-[#977427] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{editingCustomer ? 'حفظ التعديلات' : 'حفظ الفاتورة والعميل'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#192b3b] hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
      <BarcodeScannerModal
        isOpen={invScannerOpen}
        lang="ar"
        onDetected={handleInventoryBarcodeDetected}
        onClose={() => setInvScannerOpen(false)}
      />
    </div>
  );
};
