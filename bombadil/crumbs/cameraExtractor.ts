// Bombadil extraction for the drawing keys spec (3a.7c): the camera reader
// (cameraReader.ts: the keys reader of 3a.7a with one camera watch per
// drawing) in one cell. The trace's words: those of the keys reader, and
// cameraWords.ts'.
import { extract } from '@antithesishq/bombadil/browser';
import { createCameraReader } from './cameraReader.ts';

export type { CameraModel } from './cameraReader.ts';

/** The keys model with the drawings' cameras against the page, and what the generator may do. */
export const cameraCell = extract(createCameraReader());
