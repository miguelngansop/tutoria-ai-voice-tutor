// Semantic-ish chunking + contextual headers (techniques from RAG_Techniques).
//
// We split on paragraph/heading boundaries and pack into ~500-token windows with
// ~15% overlap, never crossing a detected section heading. Each chunk gets a
// contextual header — "{document title} › {section}" — prepended before embedding
// so an isolated chunk still carries where it came from.

export interface RawPage {
  page: number;
  text: string;
}

export interface Chunk {
  content: string;
  contextualHeader: string;
  page: number;
  section: string;
  tokenCount: number;
}

const TARGET_TOKENS = 500;
const OVERLAP_TOKENS = 75;

// Cheap token estimate (~4 chars/token) — good enough for window sizing.
const estTokens = (s: string) => Math.ceil(s.length / 4);

const HEADING_RE = /^(#{1,4}\s+.+|[A-Z0-9][A-Z0-9 .\-]{3,60})$/;

function looksLikeHeading(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t.startsWith("#")) return true;
  // ALL-CAPS-ish short standalone line
  return HEADING_RE.test(t) && t === t.toUpperCase() && t.split(" ").length <= 10;
}

export function chunkDocument(title: string, pages: RawPage[]): Chunk[] {
  const chunks: Chunk[] = [];
  let section = "Introduction";

  for (const { page, text } of pages) {
    const paragraphs = text
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+\n/g, " ").trim())
      .filter(Boolean);

    let buf: string[] = [];
    let bufTokens = 0;

    const flush = () => {
      if (!buf.length) return;
      const content = buf.join("\n\n");
      chunks.push({
        content,
        contextualHeader: `${title} › ${section}`,
        page,
        section,
        tokenCount: estTokens(content),
      });
      // carry overlap into the next buffer
      const tail = content.slice(-OVERLAP_TOKENS * 4);
      buf = tail ? [tail] : [];
      bufTokens = estTokens(buf.join("\n\n"));
    };

    for (const para of paragraphs) {
      const firstLine = para.split("\n")[0];
      if (looksLikeHeading(firstLine)) {
        flush();
        section = firstLine.replace(/^#+\s*/, "").trim();
        continue;
      }
      const t = estTokens(para);
      if (bufTokens + t > TARGET_TOKENS) flush();
      buf.push(para);
      bufTokens += t;
    }
    flush();
  }

  return chunks;
}

/** What we actually embed: the contextual header + the chunk body. */
export function embeddableText(c: Chunk): string {
  return `${c.contextualHeader}\n\n${c.content}`;
}
