"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Minus, Plus } from "lucide-react";
import { Avatar, Button, Modal } from "@/components/ui";
import { usePersonPhoto } from "@/components/ui/person-photo";
import { ApiError } from "@/lib/api/client";
import {
  START,
  MAX_ZOOM,
  PhotoError,
  cutPhoto,
  drawn,
  openPhoto,
  settle,
  zoomTo,
  type Crop,
} from "@/lib/photo-crop";
import { useStaffPhotoActions } from "@/lib/store/staff-photos";

/** The frame a photo is moved about in. */
const FRAME = 256;
const TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif";

const why = (caught: unknown): string =>
  caught instanceof PhotoError || caught instanceof ApiError
    ? caught.message
    : "That did not save. Try again.";

/**
 * A person's picture at the head of their page, and the way to change it.
 *
 * One press opens it. Choosing a picture goes straight to placing it, and saving it
 * puts it everywhere at once: nobody approves a photo.
 */
export function EditPhoto({
  employeeId,
  name,
  own = false,
}: {
  employeeId: string;
  name: string;
  /** Their own page, so it says "your photo". */
  own?: boolean;
}) {
  const photos = useStaffPhotoActions();
  const photo = usePersonPhoto(employeeId);
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [crop, setCrop] = useState<Crop>(START);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const face = <Avatar name={name} employeeId={employeeId} size="lg" />;
  if (!photos.ready) return face;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setRefused(null);
    try {
      setImage(await openPhoto(file));
      setCrop(START);
    } catch (caught) {
      setRefused(why(caught));
    }
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setRefused(null);
  };

  const act = async (which: "save" | "remove", work: () => Promise<void>) => {
    setBusy(which);
    setRefused(null);
    try {
      await work();
      setOpen(false);
    } catch (caught) {
      setRefused(why(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setImage(null);
          setRefused(null);
          if (photo) setOpen(true);
          else picker.current?.click();
        }}
        aria-label={
          photo
            ? own
              ? "Change your photo"
              : `Change ${name}'s photo`
            : own
              ? "Add your photo"
              : `Add a photo of ${name}`
        }
        className="group relative shrink-0 cursor-pointer rounded-full transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
      >
        {face}
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -bottom-0.5 flex size-5 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors group-hover:text-ink"
        >
          <Camera className="size-3" />
        </span>
      </button>
      <input
        ref={picker}
        type="file"
        accept={TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a photo"
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          /* So the same file can be chosen twice in a row. */
          event.target.value = "";
        }}
      />

      <Modal
        open={open}
        onClose={close}
        size="sm"
        title={own ? "Your photo" : `${name}'s photo`}
        footer={
          image ? (
            <>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() => picker.current?.click()}
              >
                Choose another
              </Button>
              <Button
                variant="accent"
                loading={busy === "save"}
                onClick={() =>
                  void act("save", async () =>
                    photos.save(employeeId, await cutPhoto(image, FRAME, crop)),
                  )
                }
              >
                Save photo
              </Button>
            </>
          ) : (
            <>
              {photo && (
                <Button
                  variant="outline"
                  loading={busy === "remove"}
                  onClick={() =>
                    void act("remove", () => photos.remove(employeeId))
                  }
                >
                  Remove photo
                </Button>
              )}
              <Button
                variant="accent"
                disabled={busy !== null}
                onClick={() => picker.current?.click()}
              >
                Choose a photo
              </Button>
            </>
          )
        }
      >
        <div className="flex flex-col items-center gap-5 py-2">
          {image ? (
            <PlacePhoto image={image} crop={crop} onCrop={setCrop} />
          ) : (
            photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo}
                alt={own ? "Your photo now" : `${name} now`}
                className="size-48 rounded-full object-cover"
              />
            )
          )}
          {refused && (
            <p role="alert" className="text-center text-body-sm text-ink">
              {refused}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

/** Drag to place it, and a slider to bring it closer. Arrow keys and + and - do the same. */
function PlacePhoto({
  image,
  crop,
  onCrop,
}: {
  image: ImageBitmap;
  crop: Crop;
  onCrop: (next: Crop) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef<{ x: number; y: number; from: Crop } | null>(null);

  useEffect(() => {
    const surface = canvas.current;
    const pen = surface?.getContext("2d");
    if (!surface || !pen) return;
    const sharp = window.devicePixelRatio || 1;
    surface.width = FRAME * sharp;
    surface.height = FRAME * sharp;
    pen.imageSmoothingQuality = "high";
    const size = drawn(image, FRAME * sharp, crop.zoom);
    pen.drawImage(
      image,
      (surface.width - size.width) / 2 + crop.x * sharp,
      (surface.height - size.height) / 2 + crop.y * sharp,
      size.width,
      size.height,
    );
  }, [image, crop]);

  const move = (x: number, y: number) =>
    onCrop(settle(image, FRAME, { ...crop, x: crop.x + x, y: crop.y + y }));
  const zoom = (to: number) => onCrop(zoomTo(image, FRAME, crop, to));

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        tabIndex={0}
        aria-label="Drag to place your photo, or use the arrow keys"
        style={{ width: FRAME, height: FRAME }}
        className="cursor-grab touch-none rounded-full bg-sunken active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-text"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          held.current = { x: event.clientX, y: event.clientY, from: crop };
        }}
        onPointerMove={(event) => {
          const start = held.current;
          if (!start) return;
          onCrop(
            settle(image, FRAME, {
              zoom: start.from.zoom,
              x: start.from.x + event.clientX - start.x,
              y: start.from.y + event.clientY - start.y,
            }),
          );
        }}
        onPointerUp={() => (held.current = null)}
        onPointerCancel={() => (held.current = null)}
        onKeyDown={(event) => {
          const step: Record<string, () => void> = {
            ArrowLeft: () => move(-8, 0),
            ArrowRight: () => move(8, 0),
            ArrowUp: () => move(0, -8),
            ArrowDown: () => move(0, 8),
            "+": () => zoom(crop.zoom + 0.2),
            "=": () => zoom(crop.zoom + 0.2),
            "-": () => zoom(crop.zoom - 0.2),
          };
          const act = step[event.key];
          if (!act) return;
          event.preventDefault();
          act();
        }}
      />
      <label className="flex w-full max-w-64 items-center gap-3 text-muted">
        <Minus aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only">How close</span>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(event) => zoom(Number(event.target.value))}
          className="h-1 w-full cursor-pointer accent-accent"
        />
        <Plus aria-hidden="true" className="size-4 shrink-0" />
      </label>
    </>
  );
}
