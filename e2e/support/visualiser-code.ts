import { readFileSync } from 'node:fs';
import type { TopicSlug } from './topics';

/** What the code panel showed for one operation, recorded from today's build. */
export interface RecordedOperation {
  args: (number | string)[];
  /** The narration line under the "Code" heading. */
  narration: string;
  /** Every line of the C code, trimmed, blank lines kept as ''. */
  code: string[];
  /** The 1-based line marked as the current step after each Next step from the start; null when the run has no steps. */
  highlightedAtEachStep: number[] | null;
}

export interface CodeRecording {
  /** Where, when and how the recording was made. */
  about: Record<string, string>;
  /** The share-link data the page was opened with. */
  data: number[];
  operations: Record<string, RecordedOperation>;
}

/** The recording in e2e/fixtures/visualiser-code/<topic>.json; its `about` says how it was made. */
export const codeRecording = (topic: TopicSlug): CodeRecording =>
  JSON.parse(readFileSync(new URL(`../fixtures/visualiser-code/${topic}.json`, import.meta.url), 'utf8')) as CodeRecording;
