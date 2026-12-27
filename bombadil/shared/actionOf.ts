// What the last action was, read from Bombadil's Action JSON: the clicked
// element's label and a custom action's name and arguments. Shared by the
// debugger and crumbs specs; it registers no extractor.
import type { JSON as JSONValue } from '@antithesishq/bombadil';
import type { Action } from '@antithesishq/bombadil/browser';

// Bombadil 0.8.1's runtime JSON uses snake_case (`text_content`,
// `accessible_name`) even though its TypeScript types declare camelCase.
export function fingerprintOf(action: Action | null): Record<string, unknown> | null {
  if (!action || typeof action !== 'object' || !('Click' in action)) return null;
  return action.Click.fingerprint as unknown as Record<string, unknown>;
}

/** Where a click landed, in px from the viewport's top left, or null when the action was no click. */
export function clickPointOf(action: Action | null): { x: number; y: number } | null {
  if (!action || typeof action !== 'object' || !('Click' in action)) return null;
  return action.Click.point;
}

/** A fingerprint's accessible name, else its text, trimmed; null when it has neither. */
export function fingerprintLabel(fingerprint: object): string | null {
  const fp = fingerprint as Record<string, unknown>;
  const label = fp.accessibleName ?? fp.accessible_name ?? fp.textContent ?? fp.text_content;
  return typeof label === 'string' ? label.trim() : null;
}

/** The clicked element's accessible name or text, or null when the action was no click. */
export function clickLabel(action: Action | null): string | null {
  const fp = fingerprintOf(action);
  return fp ? fingerprintLabel(fp) : null;
}

/** The custom action's name and arguments (`arguments` at runtime, `args` in the types). */
export function customActionOf(action: Action | null): { name: string; args: JSONValue[] } | null {
  if (!action || typeof action !== 'object' || !('Custom' in action)) return null;
  const custom = action.Custom as { name: string; args: JSONValue[]; arguments?: JSONValue[] };
  return { name: custom.name, args: custom.arguments ?? custom.args };
}
