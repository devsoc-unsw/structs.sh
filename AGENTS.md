# Agent instructions

This repo keeps its rules for agents in `.claude/rules/`. Every agent working
here follows them, whatever tool runs it, so read every file in that folder
before you plan or change anything:

- `.claude/rules/testing.md`: every behaviour change comes with a test, tests
  come first, and the test writer and the implementer are different agents.
- `.claude/rules/visualisers.md`: new visualisers, modes and reworks are built
  from the parts the existing visualisers already use, with no topic-only
  features in shared code.

The step-by-step procedures (reviewing a branch, keeping state machines
explicit, and others) are in `.claude/skills/`. Each skill's `SKILL.md` says
when it applies.

If a rule here and an instruction from your own tool disagree, the rule here
wins for this repo.
