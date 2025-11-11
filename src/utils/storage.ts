import type { FirebaseApp } from "firebase/app";
import { getFirebaseApp } from "./firebase";

type FirebaseStorageModule = typeof import("firebase/storage");

let storageModulePromise: Promise<FirebaseStorageModule> | null = null;

const loadStorageModule = async () => {
  if (!storageModulePromise) {
    storageModulePromise = import("firebase/storage");
  }
  return storageModulePromise;
};

const getStorageInstance = async (app: FirebaseApp) => {
  const storageModule = await loadStorageModule();
  return {
    module: storageModule,
    storage: storageModule.getStorage(app),
  };
};

const randomSuffix = () => Math.random().toString(36).slice(2, 8);

export type UploadDesignAssetOptions = {
  blockId?: string;
  itemId?: string;
  extension?: string;
  contentType?: string;
};

export const uploadDesignAsset = async (file: Blob | File, options: UploadDesignAssetOptions = {}) => {
  const app = await getFirebaseApp();
  const { module, storage } = await getStorageInstance(app);

  const ext = options.extension ?? inferExtension(file.type) ?? "webp";
  const safeBlock = options.blockId ?? "general";
  const safeItem = options.itemId ?? "asset";
  const path = `design/${safeBlock}/${safeItem}-${Date.now()}-${randomSuffix()}.${ext}`;
  const metadata = {
    cacheControl: "public,max-age=604800", // 7 days
    contentType: options.contentType ?? file.type ?? `image/${ext}`,
  };

  const storageRef = module.ref(storage, path);
  await module.uploadBytes(storageRef, file, metadata);
  const url = await module.getDownloadURL(storageRef);
  return { url, path };
};

const inferExtension = (contentType?: string | null) => {
  if (!contentType) {
    return null;
  }
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("png")) return "png";
  if (contentType.includes("jpeg")) return "jpg";
  if (contentType.includes("jpg")) return "jpg";
  return null;
};
