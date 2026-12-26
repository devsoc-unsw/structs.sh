export type MobilePane =
  | { status: 'files' }
  | { status: 'code' }
  | { status: 'variables' }
  | { status: 'diagram' };

type PaneEvent = { type: 'select'; pane: MobilePane['status'] } | { type: 'openFile' };

export function transition(state: MobilePane, event: PaneEvent): MobilePane {
  switch (event.type) {
    case 'select':
      return state.status === event.pane ? state : { status: event.pane };
    case 'openFile':
      return { status: 'code' };
    default:
      return event satisfies never;
  }
}
