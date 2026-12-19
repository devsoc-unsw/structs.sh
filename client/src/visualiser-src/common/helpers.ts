import { actualNodeDiameter, markerLength } from './constants';
import { DataStructure, Documentation } from './typedefs';

/**
 * Calculates the starting and ending coordinates of a pointer, given the coordinates of the centres of the
 * originating nodes and target nodes.
 * It is calculated such that the pointer starts and ends at the edge of a node, rather than the centre.
 */
export const getPointerStartEndCoordinates = (
  startCentreX: number,
  startCentreY: number,
  endCentreX: number,
  endCentreY: number,
  withArrow = true
): [[number, number], [number, number]] => {
  const radius = actualNodeDiameter / 2;
  const endOffset = radius + (withArrow ? markerLength / 2 : 0);
  const dx = endCentreX - startCentreX;
  const dy = endCentreY - startCentreY;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return [
    [startCentreX + radius * ux, startCentreY + radius * uy],
    [endCentreX - endOffset * ux, endCentreY - endOffset * uy],
  ];
};

let operationId = 0;

export const injectIds = (documentation: Documentation): Documentation => {
  Object.values(documentation).forEach((operationUsage) => {
    operationUsage.id = operationId;
    operationId += 1;
  });

  return documentation;
};

export const isImplemented = (topicTitle: string): boolean =>
  Object.values(DataStructure).includes(topicTitle.toLowerCase() as DataStructure);

export const getTopics = (): string[] => Object.values(DataStructure);
