import { test as base, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { CrumbsAboutPage } from './crumbs-about';
import { CrumbsDrawings } from './crumbs-drawings';
import { CrumbsHeaderPage } from './crumbs-header';
import { CrumbsHistoryPage } from './crumbs-history';
import { CrumbsPage } from './crumbs-page';
import { CrumbsReadouts } from './crumbs-readouts';
import { CrumbsStackPage } from './crumbs-stack';
import { CrumbsStageView } from './crumbs-stage-view';
import { CrumbsTemplatePage } from './crumbs-template-page';
import { DebuggerPage } from './debugger-page';
import { HashTablePage } from './hash-table-page';
import { HeapPage } from './heap-page';
import { LandingPage } from './landing-page';
import { DetailedVisualiserPage } from './visualiser-details';

/**
 * Tests listed in known-failures/*.json are expected to fail, with a reason.
 * Playwright reports them as passing while they fail, and as FAILING once
 * they start passing, so a fixed feature can't stay silently on the list.
 *
 * Set E2E_STRICT=1 to ignore the lists and see raw results.
 */
const knownFailuresDir = new URL('../known-failures/', import.meta.url);
const knownFailures: Record<string, string> = Object.assign(
  {},
  ...readdirSync(knownFailuresDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map(
      (name) =>
        JSON.parse(readFileSync(new URL(name, knownFailuresDir), 'utf8')) as Record<string, string>,
    ),
);

export const testKey = (titlePath: string[]) => titlePath.slice(1).join(' › ');

export const test = base.extend<{
  crumbsPage: CrumbsPage;
  crumbsReadouts: CrumbsReadouts;
  crumbsAbout: CrumbsAboutPage;
  crumbsDrawings: CrumbsDrawings;
  crumbsHeader: CrumbsHeaderPage;
  crumbsHistory: CrumbsHistoryPage;
  crumbsStack: CrumbsStackPage;
  crumbsStage: CrumbsStageView;
  crumbsTemplate: CrumbsTemplatePage;
  debuggerPage: DebuggerPage;
  hashTable: HashTablePage;
  heap: HeapPage;
  landingPage: LandingPage;
  visualiser: DetailedVisualiserPage;
  knownFailure: void;
}>({
  knownFailure: [
    async ({}, use, testInfo) => {
      const reason = knownFailures[testKey(testInfo.titlePath)];
      if (reason && !process.env.E2E_STRICT) testInfo.fail(true, reason);
      await use();
    },
    { auto: true },
  ],
  crumbsPage: async ({ page }, use) => {
    await use(new CrumbsPage(page));
  },
  crumbsReadouts: async ({ page }, use) => {
    await use(new CrumbsReadouts(page));
  },
  crumbsDrawings: async ({ page }, use) => {
    await use(new CrumbsDrawings(page));
  },
  crumbsAbout: async ({ page }, use) => {
    await use(new CrumbsAboutPage(page));
  },
  crumbsHeader: async ({ page }, use) => {
    await use(new CrumbsHeaderPage(page));
  },
  crumbsHistory: async ({ page }, use) => {
    await use(new CrumbsHistoryPage(page));
  },
  crumbsStack: async ({ page }, use) => {
    await use(new CrumbsStackPage(page));
  },
  crumbsStage: async ({ page }, use) => {
    await use(new CrumbsStageView(page));
  },
  crumbsTemplate: async ({ page }, use) => {
    await use(new CrumbsTemplatePage(page));
  },
  debuggerPage: async ({ page }, use) => {
    await use(new DebuggerPage(page));
  },
  hashTable: async ({ page }, use) => {
    await use(new HashTablePage(page));
  },
  heap: async ({ page }, use) => {
    await use(new HeapPage(page));
  },
  landingPage: async ({ page }, use) => {
    await use(new LandingPage(page));
  },
  visualiser: async ({ page }, use) => {
    await use(new DetailedVisualiserPage(page));
  },
});

export { expect };
