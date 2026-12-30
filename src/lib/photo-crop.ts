/**
 * Fitting a chosen picture into a square, and making it small enough to keep.
 *
 * `x` and `y` are how far the picture's middle sits from the frame's middle, in
 * frame pixels. At zoom 1 the short side fills the frame exactly.
 */
export type Crop = { zoom: number; x: number; y: number };
export type Size = { width: number; height: number };

export const MAX_ZOOM = 4;
export const START: Crop = { zoom: 1, x: 0, y: 0 };

/** How big the picture is drawn, for a frame this wide. */
export function drawn(image: Size, frame: number, zoom: number): Size {
  const scale = (frame / Math.min(image.width, image.height)) * zoom;
  return { width: image.width * scale, height: image.height * scale };
}

/** The nearest crop with no empty edge: the picture always covers the frame. */
export function settle(image: Size, frame: number, crop: Crop): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom));
  const size = drawn(image, frame, zoom);
  const within = (value: number, side: number) => {
    const spare = Math.max(0, (side - frame) / 2);
    /* `|| 0` so a picture with no room to move is at 0 and not at -0. */
    return Math.min(spare, Math.max(-spare, value)) || 0;
  };
  return {
    zoom,
    x: within(crop.x, size.width),
    y: within(crop.y, size.height),
  };
}

/** Zooming keeps whatever is in the middle of the frame in the middle. */
export function zoomTo(
  image: Size,
  frame: number,
  crop: Crop,
  zoom: number,
): Crop {
  const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const by = next / crop.zoom;
  return settle(image, frame, { zoom: next, x: crop.x * by, y: crop.y * by });
}

/** The square of the original picture that is inside the frame. */
export function sourceSquare(image: Size, frame: number, crop: Crop) {
  const { zoom, x, y } = settle(image, frame, crop);
  const scale = (frame / Math.min(image.width, image.height)) * zoom;
  const side = frame / scale;
  return {
    left: image.width / 2 - x / scale - side / 2,
    top: image.height / 2 - y / scale - side / 2,
    side,
  };
}

/** What is stored. Three times the largest place a face is drawn. */
const EDGE = 320;
/** Under the API's 60 KB, with room to spare. */
const MOST_BYTES = 56 * 1024;

export class PhotoError extends Error {}

export async function openPhoto(file: File): Promise<ImageBitmap> {
  try {
    /* The camera writes which way up the picture is beside it, not in it. */
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError(
      "We could not open that picture. Choose a JPG, PNG or WebP.",
    );
  }
}

/** The square as a JPEG, in the text form the API takes. */
export async function cutPhoto(
  image: ImageBitmap,
  frame: number,
  crop: Crop,
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = EDGE;
  canvas.height = EDGE;
  const pen = canvas.getContext("2d");
  if (!pen) throw new PhotoError("That picture could not be saved. Try again.");
  /* A see-through picture would turn black in a JPEG. */
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, EDGE, EDGE);
  pen.imageSmoothingQuality = "high";
  const { left, top, side } = sourceSquare(image, frame, crop);
  pen.drawImage(image, left, top, side, side, 0, 0, EDGE, EDGE);
  for (const quality of [0.88, 0.75, 0.6, 0.4]) {
    const text = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
    if (text !== "" && (text.length * 3) / 4 <= MOST_BYTES) return text;
  }
  throw new PhotoError("That picture is too detailed. Choose another.");
}
