import { SVG } from '@svgdotjs/svg.js';
import { Documentation } from './typedefs';
import { getCanvasTarget } from './canvasTarget';

abstract class GraphicalDataStructure {
  public constructor() {
    const target = getCanvasTarget();
    SVG(target.canvas).clear();
    SVG(target.code).clear();
    // Set the code container height to 0 to prevent scrolling due to overflow
    const codeContainer = document.getElementById(target.codeContainer);
    if (codeContainer) {
      codeContainer.style.height = '0';
    }
  }

  public abstract get documentation(): Documentation;

  public abstract generate(): void;

  /** Check structure-specific rules before the controller replaces the last animation. */
  public validateOperation?(command: string, args: string[]): string;

  // Return data of the data structure in the form of an array
  public get data(): number[] {
    return [1, 2, 3];
  }

  // Loads data structure from given data
  public load(data: number[]): void {
    console.log('Loading data structure with data: ', data);
  }

  /** The state a theme switch rebuilds the structure from. Values by default. */
  public snapshotState(): unknown {
    return this.data;
  }

  /** Rebuilds the structure from what `snapshotState` returned. */
  public restoreState(state: unknown): void {
    if (Array.isArray(state)) this.load(state as number[]);
  }

  /** Empty state carrying any variant to preserve across Clear and New, or undefined for none. */
  public emptyVariantState(): unknown {
    return undefined;
  }
}

export default GraphicalDataStructure;
