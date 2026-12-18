// The same label connects an approved folder to its project week. This is
// only a grouping key, never permission to read the folder or a secret.
export function studyKey(key) {
  let a = 2166136261,
    b = 5381;
  for (const c of String(key)) {
    a = Math.imul(a ^ c.codePointAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.codePointAt(0);
  }
  return (a >>> 0).toString(16) + '.' + (b >>> 0).toString(16);
}
