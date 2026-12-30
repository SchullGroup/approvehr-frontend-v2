import { apiBaseUrl, request } from "./client";

/** Who has a photo, and today's key to them. `photos` maps an employee to a version. */
export type ApiPhotoDirectory = {
  organizationId: string;
  key: string;
  photos: Record<string, string>;
};

export const photosApi = {
  directory: (signal?: AbortSignal) =>
    request<ApiPhotoDirectory>("/photos", signal ? { signal } : {}),

  save: (employeeId: string, imageBase64: string) =>
    request<{ employeeId: string; version: string }>(`/photos/${employeeId}`, {
      method: "PUT",
      body: { imageBase64 },
    }),

  remove: (employeeId: string) =>
    request<{ employeeId: string; removed: boolean }>(`/photos/${employeeId}`, {
      method: "DELETE",
    }),
};

/** The address of somebody's photo. The version is in it so a new picture is asked for. */
export function photoAddress(
  directory: ApiPhotoDirectory,
  employeeId: string,
): string | undefined {
  const version = directory.photos[employeeId];
  return version === undefined
    ? undefined
    : `${apiBaseUrl}/photos/${directory.organizationId}/${employeeId}?v=${encodeURIComponent(version)}&k=${encodeURIComponent(directory.key)}`;
}
