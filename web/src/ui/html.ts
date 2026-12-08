/**
 * Small HTML escaping utility shared across DOM-rendering UI components.
 */

/**
 * Escapes HTML special characters (including single quotes) for safe interpolation
 * into DOM template strings and attribute values.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
