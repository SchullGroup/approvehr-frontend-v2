"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { PersonPhotoContext } from "@/components/ui/person-photo";
import {
  photoAddress,
  photosApi,
  type ApiPhotoDirectory,
} from "@/lib/api/photos";
import { useRevalidation } from "@/lib/revalidate";
import { useSession } from "./session";

/**
 * Everybody's picture, read once for the whole app.
 *
 * A failed read is not reported: initials are what everybody had before there were
 * photos, so nothing on the page is wrong without them.
 */
const Actions = createContext<{
  /** Photos live on the server, so there is nowhere to keep one without it. */
  ready: boolean;
  save: (employeeId: string, imageBase64: string) => Promise<void>;
  remove: (employeeId: string) => Promise<void>;
}>({
  ready: false,
  save: () => Promise.reject(new Error("Not signed in.")),
  remove: () => Promise.reject(new Error("Not signed in.")),
});

export const useStaffPhotoActions = () => useContext(Actions);

export function StaffPhotosProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isConnected } = useSession();
  const revalidation = useRevalidation();
  const [directory, setDirectory] = useState<ApiPhotoDirectory | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    const stop = new AbortController();
    photosApi
      .directory(stop.signal)
      .then(setDirectory)
      .catch(() => undefined);
    return () => stop.abort();
  }, [isConnected, revalidation]);

  const shown = isConnected ? directory : null;
  const find = useCallback(
    (employeeId: string) =>
      shown ? photoAddress(shown, employeeId) : undefined,
    [shown],
  );

  const actions = useMemo(
    () => ({
      ready: shown !== null,
      save: async (employeeId: string, imageBase64: string) => {
        const { version } = await photosApi.save(employeeId, imageBase64);
        setDirectory(
          (was) =>
            was && {
              ...was,
              photos: { ...was.photos, [employeeId]: version },
            },
        );
      },
      remove: async (employeeId: string) => {
        await photosApi.remove(employeeId);
        setDirectory((was) => {
          if (!was) return was;
          const photos = { ...was.photos };
          delete photos[employeeId];
          return { ...was, photos };
        });
      },
    }),
    [shown],
  );

  return (
    <PersonPhotoContext.Provider value={find}>
      <Actions.Provider value={actions}>{children}</Actions.Provider>
    </PersonPhotoContext.Provider>
  );
}
