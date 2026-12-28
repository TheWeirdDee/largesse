import { pieces } from "@/lib/docs";
import { DocsLink } from "./link";

/** One line of text with its bold words, code and links. */
export function Text({ children }: { children: string }) {
  let at = 0;
  return pieces(children).map((piece) => {
    const key = at;
    at += piece.text.length;
    if (piece.kind === "bold") {
      return (
        <strong key={key} className="font-[720]">
          {piece.text}
        </strong>
      );
    }
    if (piece.kind === "code") return <Code key={key}>{piece.text}</Code>;
    if (piece.kind === "link") {
      const label = piece.text.replaceAll("`", "");
      const look = "link font-[620] text-brick-deep";
      return piece.href.startsWith("/") ? (
        <DocsLink key={key} href={piece.href} className={look}>
          {label}
        </DocsLink>
      ) : (
        <a key={key} href={piece.href} className={look}>
          {label}
        </a>
      );
    }
    return piece.text;
  });
}

function Code({ children }: { children: string }) {
  return (
    <code className="typed rounded-slip bg-ink/8 px-1.5 py-0.5 text-[0.94em] [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}
