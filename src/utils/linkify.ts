export interface TextPart {
  text: string;
  url?: string;   // set for web addresses and phone numbers
}

const LINK = /((?:https?:\/\/)?\b(?:[a-z0-9-]+\.)+(?:gov|mil|com|org)\b(?:\/[^\s,()]*[^\s,().;:'"])?)|(\b(?:1-)?\d{3}-\d{3}-\d{4}\b)/gi;

/** Splits text so web addresses and US phone numbers can be tapped. Email addresses stay plain. */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const start = m.index ?? 0;
    if (text[start - 1] === '@') continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    const found = m[0];
    const url = m[2] ? `tel:${found.replace(/-/g, '')}` : /^https?:/i.test(found) ? found : `https://${found}`;
    parts.push({ text: found, url });
    last = start + found.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
