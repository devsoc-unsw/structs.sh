/** A button's accessible name. IconTooltip names the playback buttons through `aria-labelledby`. */
export function buttonLabel(doc: Document, button: Element): string {
  const direct = button.getAttribute('aria-label')?.trim();
  if (direct) return direct;
  const ids = (button.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  const labelled = ids
    .map((id) => (doc.getElementById(id)?.textContent ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return labelled || (button.textContent ?? '').trim();
}
