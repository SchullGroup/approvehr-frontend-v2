/**
 * Closing a popup before the panel around it.
 *
 * `Drawer` and `Modal` close on Escape from a listener on the document, in the
 * capture phase, which runs before anything inside gets the key. So Escape with a
 * list open would close the whole panel and take the half-made choice with it. They
 * ask `closeTopPopup()` first: if something inside is open it is closed and the panel
 * stays.
 *
 * A popup that has the focus and handles Escape itself needs none of this: it marks
 * itself `data-escape-to-popup` while it is open (`useFocusTrap`).
 */

const open: (() => void)[] = [];

/** Register an open popup. Returns the function that unregisters it. */
export function registerPopup(close: () => void): () => void {
  open.push(close);
  return () => {
    const at = open.lastIndexOf(close);
    if (at >= 0) open.splice(at, 1);
  };
}

/** Closes the innermost open popup, if any. True when it closed one. */
export function closeTopPopup(): boolean {
  const close = open[open.length - 1];
  if (!close) return false;
  close();
  return true;
}
