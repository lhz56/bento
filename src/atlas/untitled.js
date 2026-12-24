// A step's words without its own title in front: the walk (ui/atlas/useGuide.js) and the card in chat (mcp/card).
/** "The engine. It works through…" under the heading "The engine": the heading has said it @param {string} text @param {string | null} [name] */
export const untitled = (text, name) => {
  if (!name || !text?.startsWith(name) || !/^[.:] /.test(text.slice(name.length))) return text;
  const rest = text.slice(name.length + 2);
  // (code keeps its small letter: requests.get(…))
  if (/^\w+[.(]\w*/.test(rest)) return rest;
  return rest[0].toUpperCase() + rest.slice(1);
};
