import { afterEach, describe, expect, it } from 'vitest';
import { openTabChannel } from './tabChannel';

/** The BroadcastChannel the crumbs page's tabs share. Uses Node's real BroadcastChannel. */
describe('openTabChannel', () => {
  let channel: BroadcastChannel | null = null;
  afterEach(() => {
    channel?.close();
    channel = null;
  });

  it('opens the channel named crumbs', () => {
    channel = openTabChannel();
    expect(
      channel,
      'openTabChannel() where BroadcastChannel exists: expected a channel, got null'
    ).not.toBeNull();
    expect(channel?.name, 'openTabChannel(): BroadcastChannel name shared by the crumbs tabs').toBe(
      'crumbs'
    );
  });
});
