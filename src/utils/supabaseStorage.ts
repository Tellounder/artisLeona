import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Faltan las variables VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY');
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);
const bucketName = 'desing-asset';


type UploadOptions = {
  blockId?: string;
  itemId?: string;
  extension?: string;
  contentType?: string;
};

const randomSuffix = () => Math.random().toString(36).slice(2, 8);

export async function uploadDesignAssetToSupabase(file: Blob | File, options: UploadOptions = {}) {
  const ext = options.extension ?? inferExtension(file.type) ?? 'webp';
  const safeBlock = options.blockId ?? 'general';
  const safeItem = options.itemId ?? 'asset';
  const path = `${safeBlock}/${safeItem}-${Date.now()}-${randomSuffix()}.${ext}`;
  const contentType = options.contentType ?? file.type ?? `image/${ext}`;

  const { error } = await supabase.storage
    .from(bucketName)
    .upload(path, file, {
      cacheControl: '604800',
      upsert: true,
      contentType,
    });

  if (error) {
    throw new Error(`Error al subir imagen: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucketName).getPublicUrl(path);

  if (!data?.publicUrl) {
    throw new Error('No pudimos obtener la URL pública de la imagen.');
  }

  return {
    url: data.publicUrl,
    path,
  };
}

const inferExtension = (contentType?: string | null) => {
  if (!contentType) return null;
  if (contentType.includes('webp')) return 'webp';
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('jpeg')) return 'jpg';
  if (contentType.includes('jpg')) return 'jpg';
  return null;
};
