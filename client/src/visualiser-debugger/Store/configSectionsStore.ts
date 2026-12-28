import { create } from 'zustand';

export type ConfigSection = 'types' | 'stackVariables';

type ConfigSections = Record<ConfigSection, 'open' | 'closed'>;

/** The Configure tab's sections. Kept here because the tab unmounts while Inspect is shown. */
export const useConfigSectionsStore = create<ConfigSections>(() => ({
  types: 'open',
  stackVariables: 'open',
}));

export const toggleConfigSection = (section: ConfigSection) =>
  useConfigSectionsStore.setState((sections) => ({
    [section]: sections[section] === 'open' ? 'closed' : 'open',
  }));
