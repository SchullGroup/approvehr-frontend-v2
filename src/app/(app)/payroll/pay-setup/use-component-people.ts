"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import {
  payComponentsApi,
  type ApiComponentPeople,
} from "@/lib/api/pay-components";

/**
 * Everybody who could have one allowance or deduction, and whether they do.
 *
 * The API gives this list only to somebody who may define a component, so
 * `enabled` is false for anybody else rather than asking and being refused.
 */
export function useComponentPeople(componentId: string, enabled: boolean) {
  const [state, setState] = useState<{
    data: ApiComponentPeople | null;
    error: ApiError | null;
    loading: boolean;
  }>({ data: null, error: null, loading: enabled });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await payComponentsApi.people(componentId);
        if (!cancelled) setState({ data, error: null, loading: false });
      } catch (caught) {
        if (!cancelled)
          setState({
            data: null,
            error:
              caught instanceof ApiError
                ? caught
                : new ApiError(0, "unknown", "Something went wrong."),
            loading: false,
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [componentId, enabled, tick]);

  return { ...state, reload: useCallback(() => setTick((n) => n + 1), []) };
}
