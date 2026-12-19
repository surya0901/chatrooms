// Everything a client sends goes through here before it touches room state.
// The browser renders messages with textContent, so this is not HTML escaping.
// It is about shape: length limits, no control characters, no empty strings.

export const LIMITS = { name: 20, room: 24, text: 500 };

const CONTROL = /[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f]/g;

function tidy(value) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
}

export function cleanName(value) {
  const name = tidy(value);
  if (!name || name.length > LIMITS.name) return null;
  return name;
}

// Room names end up in the URL hash, so keep them to a slug.
export function cleanRoom(value) {
  const room = tidy(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!room || room.length > LIMITS.room) return null;
  return room;
}

export function cleanText(value) {
  if (typeof value !== 'string') return null;
  // Keep line breaks inside a message, drop everything else in the control range.
  const text = value
    .split('\n')
    .map((line) => line.replace(CONTROL, ' ').trimEnd())
    .join('\n')
    .trim();
  if (!text || text.length > LIMITS.text) return null;
  return text;
}
