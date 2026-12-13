# Agent Guidelines

## Dependencies

- **Always install exact versions of dependencies** (use `--save-exact` or `-E` flag with `pnpm add`). Do not use `^` or `~` ranges.

## Code Quality

- **Run lint, knip, test, and typecheck after making code changes.** Use `pnpm lint`, `pnpm knip`, `pnpm test:graphql`, `pnpm test:web`, `pnpm test:browser` (web's in-browser tests, such as the post editor's), and `pnpm typecheck` as appropriate for the workspaces affected.

## Translations

- **Every string a reader sees is in English and Spanish**, on the site and in the Apple and Android apps. [`TRANSLATIONS.md`](./TRANSLATIONS.md) has where each surface's strings are, the words to use, and how the site's pages follow their language. The admin is in English alone.
- **Add a string's translations with it.** `pnpm --filter @highforthis/shared test` fails on a string without one, and on English that two surfaces translate differently.

## iOS app

- **Work in `apple/` follows [`apple/AGENTS.md`](./apple/AGENTS.md)**, which has its own build, test and formatting commands.

## Android app

- **Work in `android/` follows [`android/AGENTS.md`](./android/AGENTS.md)**, which has its own build, test, lint and formatting commands.

## Git

- **Always confirm with the user before committing.** Present a summary of the changes and the proposed commit message, then ask for a simple yes/no before creating a commit, including through `gh stack add -m`.
- When amending, confirm as well unless the user explicitly says "amend" in the same message as the change request.
- **Automatically push after every commit or amend** (`git push` or `git push --force-with-lease` for amends).

### Stacked pull requests

- Use [GitHub's `gh-stack` skill](.agents/skills/gh-stack/SKILL.md) for dependent PRs. Start with `gh stack init <branch>` and add each dependent branch with `gh stack add <branch>`. Give each branch the prefix configured for your agent.
- After an approved commit or amend on a stack, use `gh stack push`. If a lower layer changed, run `gh stack rebase --upstack` first. Use `gh stack submit --auto` when asked to publish the PRs.
