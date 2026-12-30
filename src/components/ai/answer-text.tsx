import { TextLink } from "@/components/ui";

/**
 * An answer's words, with the pages it names made into links.
 *
 * The assistant writes a page as `[Leave](/people/leave)`. Only an address inside this app
 * becomes a link: the words came from a model reading text that people typed, so anything
 * else keeps its name and loses its address.
 */

type Piece = { text: string; href?: string };

/** A stray space inside the brackets is the model's slip, not part of the address. */
const LINK = /\[([^\][\n]+)\]\([ \t]*([^)\s]*)[ \t]*\)/g;

/** One slash and then a page of ours: not `//elsewhere.com`, not `https:`. */
const OURS = /^\/[a-z0-9][\w\-/]*(\?[\w\-=&%.]*)?(#[\w-]*)?$/i;

export function piecesOf(answer: string): Piece[] {
  const text = answer.replaceAll("**", "");
  const pieces: Piece[] = [];
  let from = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, name = "", href = ""] = match;
    if (match.index > from)
      pieces.push({ text: text.slice(from, match.index) });
    pieces.push(OURS.test(href) ? { text: name, href } : { text: name });
    from = match.index + whole.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from) });
  return pieces;
}

/** Holds back a link that is still being written, so its address never flashes past. */
export const settled = (streaming: string): string =>
  streaming.replace(/\[[^\][\n]*(\]\([^)\n]*|\])?$/, "");

export function AnswerText({ children }: { children: string }) {
  return piecesOf(children).map((piece, at) =>
    piece.href === undefined ? (
      piece.text
    ) : (
      <TextLink key={`${String(at)}${piece.href}`} href={piece.href}>
        {piece.text}
      </TextLink>
    ),
  );
}
