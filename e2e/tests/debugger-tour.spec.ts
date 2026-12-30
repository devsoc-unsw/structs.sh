import { DebuggerTour, dismissals } from '../support/debugger-tour';
import { expect, test } from '../support/test';

const WELCOME = 'Welcome to Structs.sh';
const MENU = 'The Onboarding Menu';

// B6: joyride reports the X, Escape and an overlay click as "close". The tour must end
// there and then, not move on and leave a beacon for the next step.
for (const how of dismissals) {
  test(`${how} ends the tour on any step, and the onboarding button restarts it`, async ({ debuggerPage }) => {
    const tour = new DebuggerTour(debuggerPage);
    await tour.openFirstVisit();
    await expect(tour.heading, 'a first visit to /debugger should open the tour on its welcome step').toHaveText(WELCOME);
    await tour.dismiss(how);
    await tour.expectEnded(`${how} on step 1 ("${WELCOME}")`);

    await tour.restart();
    await expect(tour.heading, `after ${how} ended the tour, the onboarding button should restart it from the welcome step`).toHaveText(WELCOME);
    // A close left over from the last tour must not end this one: Next still moves on.
    await tour.next(1);
    await expect(tour.heading, `Next on the welcome step of the restarted tour (after ${how}) should open step 2`).toHaveText(MENU);
    await tour.dismiss(how);
    await tour.expectEnded(`${how} on step 2 ("${MENU}") of a restarted tour`);

    await tour.restart();
    await expect(tour.heading, `after ${how} ended step 2, the onboarding button should restart from the welcome step`).toHaveText(WELCOME);
  });
}
