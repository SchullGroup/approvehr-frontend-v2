"use client";

import { useRef, useState } from "react";
import { Button, ConfirmDialog, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { ACCEPTED_LOGO_TYPES, LogoError, prepareLogo } from "@/lib/logo-file";
import { useCompanyLogo } from "@/lib/store/company";

/**
 * The company's logo, which goes on the payslip masthead.
 *
 * ## The file never leaves the browser as a file
 *
 * There is no upload endpoint in this product and no object storage behind
 * one — see the seam note in `careers/storage.ts`. Rather than declare a
 * capability nobody has wired, this reads the file to an image `data:` URI
 * and sends it as one, and the API stores it on `Organization.logoUrl`.
 *
 * That is the right trade for *this* file and the wrong one for every other
 * file in the product: there is one logo per company, it is measured in
 * kilobytes, and every screen that renders it needs it inline anyway. A
 * receipt or a CV is large, numerous, and arrives from outside — those still
 * need real storage, and this is not a precedent for them.
 *
 * ## The limits are checked here and again on the server
 *
 * Not instead of. The server's refusals are the real ones and are rendered
 * verbatim when they arrive; these exist so the common mistakes — a
 * photograph, a PDF, a file that is not an image at all — are answered before
 * a 64KB round trip rather than after one.
 *
 * SVG is accepted, and it used to be refused. `lib/logo-file.ts` carries that
 * whole argument — the short version is that both places this value renders
 * are `<img>`, which cannot run script, and the markup is stripped before it
 * is stored regardless of that.
 *
 * ## Too large is resized here rather than refused
 *
 * The old behaviour was a refusal telling somebody to go and export the file
 * smaller, which sends a person who wanted a logo on their payslip off to
 * find image software. `prepareLogo` brings it down instead, and the preview
 * shows the result.
 */

export function CompanyLogo() {
  const logo = useCompanyLogo();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function choose(file: File) {
    setError(null);
    setPreparing(true);

    try {
      const prepared = await prepareLogo(file);
      await logo.save(prepared.dataUri);
    } catch (caught) {
      setError(
        caught instanceof LogoError || caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    } finally {
      setPreparing(false);
    }
  }

  async function remove() {
    setError(null);
    try {
      await logo.save(null);
      setRemoving(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not save. Try again.",
      );
    }
  }

  if (logo.loading) return <Skeleton className="h-9 w-32" />;

  return (
    <>
      <span className="flex flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
        {/* Plain white, not the page's own colour: a payslip is printed on
            white, and a logo with a white edge would look right here and wrong
            there in the dark. */}
        {logo.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo.logoUrl}
            alt="Your company logo"
            className="mr-1 max-h-10 max-w-40 rounded-sm bg-white object-contain p-1"
          />
        )}
        {logo.available ? (
          <>
            <Button
              variant="outline"
              size="sm"
              loading={!removing && (logo.saving || preparing)}
              onClick={() => input.current?.click()}
            >
              {logo.logoUrl ? "Replace" : "Upload"}
            </Button>
            {logo.logoUrl && (
              <Button
                variant="ghost"
                size="sm"
                disabled={logo.saving || preparing}
                onClick={() => {
                  setError(null);
                  setRemoving(true);
                }}
              >
                Remove
              </Button>
            )}
          </>
        ) : (
          !logo.logoUrl && (
            <span className="font-normal text-muted">Not kept in the demo</span>
          )
        )}
      </span>
      {error && !removing && (
        <span
          role="alert"
          className="mt-1 block text-body-sm font-normal text-ink"
        >
          {error}
        </span>
      )}
      <input
        ref={input}
        type="file"
        aria-label="Choose a logo"
        accept={ACCEPTED_LOGO_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          /* Cleared so choosing the same file twice still fires a change: the
             second attempt after a failed one is exactly the case that would
             otherwise silently do nothing. */
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
      <ConfirmDialog
        open={removing}
        title="Remove the logo?"
        body="Payslips and emails will show the company name on its own."
        confirmLabel="Remove the logo"
        loading={logo.saving}
        notice={error}
        onClose={() => setRemoving(false)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
