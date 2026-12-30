"use client";

import { createContext, useContext } from "react";

/**
 * How `Avatar` finds a person's picture without knowing where pictures come from.
 * The app fills it in once (`StaffPhotosProvider`); anywhere it is not filled in,
 * everybody is their initials.
 */
export const PersonPhotoContext = createContext<
  (employeeId: string) => string | undefined
>(() => undefined);

export function usePersonPhoto(employeeId?: string | null): string | undefined {
  const find = useContext(PersonPhotoContext);
  return employeeId ? find(employeeId) : undefined;
}
