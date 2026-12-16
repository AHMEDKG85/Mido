import {
  ConfirmationResult,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  DocumentReference,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getDownloadURL, getStorage, ref, uploadBytesResumable } from 'firebase/storage';
import { storefrontAuth, storefrontDb } from '../lib/storefrontFirebase';

export const shopAuth = storefrontAuth;
export const shopDb = storefrontDb;

const shopFunctions = getFunctions(storefrontDb.app);
const shopStorage = getStorage(storefrontDb.app);

export interface CatalogVariant {
  id: string;
  colorName: string;
  colorHex: string;
  stock: number;
  active?: boolean;
  images: string[];
  price?: number;
  sku?: string;
  barcode?: string;
  sortOrder?: number;
}

export interface CatalogProduct {
  id: string;
  slug?: string;
  name: string;
  category: string;
  price: number;
  discountPrice?: number;
  shortDesc: string;
  fullDesc: string;
  brand?: string;
  published: boolean;
  stockEstimate?: boolean;
  featured?: boolean;
  newArrival?: boolean;
  variants: CatalogVariant[];
  imageUrl: string;
  images: string[];
}

export interface StoreOrderItem {
  productId?: string;
  variantId?: string;
  productName: string;
  colorName: string;
  colorHex: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StoreOrder {
  id: string;
  orderCode: string;
  invoiceNumber: string;
  customerUid?: string;
  customerName: string;
  customerPhone: string;
  subtotal?: number;
  discountAmount?: number;
  pointsRedeemed?: number;
  total: number;
  depositAmount: number;
  balanceAmount: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference?: string;
  refundReference?: string;
  pickupAddressSnapshot?: string;
  paymentInstructionSnapshot?: string;
  items: StoreOrderItem[];
  createdAt?: { toDate?: () => Date };
  createdAtMs?: number;
}

export function toProduct(id: string, raw: Record<string, unknown>): CatalogProduct {
  const variantsRaw = Array.isArray(raw.variants) ? raw.variants : [];
  const variants: CatalogVariant[] = variantsRaw.map((entry, idx) => {
    const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const images = Array.isArray(obj.images)
      ? obj.images.map((item) => String(item || '')).filter(Boolean)
      : [];
    const variantPrice = Number(obj.price);
    return {
      id: String(obj.id ?? idx + 1),
      colorName: String(obj.colorName || 'أساسي'),
      colorHex: String(obj.colorHex || '#111827'),
      stock: Math.max(0, Math.floor(Number(obj.stock) || 0)),
      active: obj.active !== false,
      images,
      ...(Number.isFinite(variantPrice) && variantPrice > 0 ? { price: variantPrice } : {}),
      ...(obj.sku ? { sku: String(obj.sku) } : {}),
      ...(obj.barcode ? { barcode: String(obj.barcode) } : {}),
      ...(typeof obj.sortOrder === 'number' ? { sortOrder: obj.sortOrder } : {}),
    };
  });

  const topImages = Array.isArray(raw.images)
    ? raw.images.map((item) => String(item || '')).filter(Boolean)
    : [];
  const firstVariantImg = variants.find((v) => v.images.length > 0)?.images[0] || '';
  const imageUrl = String(raw.imageUrl || topImages[0] || firstVariantImg || '');
  const images = topImages.length > 0 ? topImages : imageUrl ? [imageUrl] : [];
  const discountPrice = Number(raw.discountPrice);

  return {
    id,
    ...(raw.slug ? { slug: String(raw.slug) } : {}),
    name: String(raw.name || 'منتج'),
    category: String(raw.category || 'prescription'),
    price: Math.max(0, Number(raw.price) || 0),
    ...(Number.isFinite(discountPrice) && discountPrice > 0 ? { discountPrice } : {}),
    shortDesc: String(raw.shortDesc || ''),
    fullDesc: String(raw.fullDesc || raw.shortDesc || ''),
    ...(raw.brand ? { brand: String(raw.brand) } : {}),
    published: raw.published !== false,
    stockEstimate: raw.stockEstimate === true,
    featured: raw.featured === true,
    newArrival: raw.newArrival === true,
    variants,
    imageUrl,
    images,
  };
}

export function subscribeCatalog(
  onProducts: (products: CatalogProduct[]) => void,
  onError: (error: Error) => void
): () => void {
  const q = query(collection(shopDb, 'products'), where('published', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        toProduct(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      onProducts(items);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

export function subscribeCustomerOrders(
  uid: string,
  onOrders: (orders: StoreOrder[]) => void,
  onError: (error: Error) => void
): () => void {
  const q = query(collection(shopDb, 'orders'), where('customerUid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const orders = snapshot.docs
        .map((docSnap) => ({
          id: docSnap.id,
          ...(docSnap.data() as Omit<StoreOrder, 'id'>),
        }))
        .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
      onOrders(orders);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

export function watchCustomerAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(shopAuth, cb);
}

export function sendPhoneCode(
  phone: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  return signInWithPhoneNumber(shopAuth, phone, verifier);
}

export function signOutCustomer(): Promise<void> {
  return signOut(shopAuth);
}

export function callable<Req = unknown, Res = unknown>(name: string) {
  return httpsCallable<Req, Res>(shopFunctions, name);
}

export function shopUserRef(uid: string): DocumentReference {
  return doc(shopDb, 'users', uid);
}

export function uploadStorefrontProductImage(
  folder: string,
  id: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = `${safeFolder}/${safeId}/${Date.now()}.${ext}`;
  const storageRef = ref(shopStorage, path);
  const task = uploadBytesResumable(storageRef, file);

  return new Promise((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          onProgress?.(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => reject(error),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}
