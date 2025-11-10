import { useCallback, useEffect, useState } from "react";
import { api, type ApiDesignContentData } from "utils/api";

type HookState = {
  data: ApiDesignContentData | null;
  loading: boolean;
  error: string | null;
  refetch: (force?: boolean) => Promise<void>;
};

let designContentCache: ApiDesignContentData | null = null;
let designContentPromise: Promise<ApiDesignContentData | null> | null = null;

const fetchDesignContent = async (): Promise<ApiDesignContentData | null> => {
  const document = await api.design.getVisualContent();
  return (document?.data as ApiDesignContentData) ?? null;
};

export function useDesignContent(): HookState {
  const [data, setData] = useState<ApiDesignContentData | null>(designContentCache);
  const [loading, setLoading] = useState(!designContentCache);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      try {
        setLoading(true);
        setError(null);

        if (!designContentPromise || force) {
          designContentPromise = fetchDesignContent()
            .then((payload) => {
              designContentCache = payload;
              return payload;
            })
            .finally(() => {
              designContentPromise = null;
            });
        }

        const payload = await designContentPromise;
        setData(payload);
      } catch (err) {
        const message = err instanceof Error ? err.message : "No pudimos cargar el contenido visual.";
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!designContentCache) {
      load().catch(() => undefined);
    }
  }, [load]);

  return {
    data,
    loading,
    error,
    refetch: async (force = false) => {
      await load(force);
    },
  };
}
