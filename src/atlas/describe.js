// a repo's description as a sentence: no emoji or :shortcodes: in front, its first sentence or two
/** @param {string | null | undefined} text */
export const describe = (text) => {
  const s = String(text || '')
    .replace(/:[a-z0-9_+-]+:/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= 180) return s;
  const cut = s.slice(0, 180);
  const end = cut.lastIndexOf('. ');
  return end > 60 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};
