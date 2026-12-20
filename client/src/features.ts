// Local development and the regular test suite include the game. Release
// images set this explicitly, independently of the shared wasm engine.
export const crumbsEnabled = (import.meta.env.VITE_CRUMBS_ENABLED ?? 'true') === 'true';
