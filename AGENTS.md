# Agent Guidelines

## Dependencies

- **Always install exact versions of dependencies** (use `--save-exact` or `-E` flag with `pnpm add`). Do not use `^` or `~` ranges.

## Code Quality

- **Run lint, knip, test, and typecheck after making code changes.** Use `pnpm lint`, `pnpm knip`, `pnpm test:graphql`, `pnpm test:web`, `pnpm test:browser` (web's in-browser tests, such as the post editor's), and `pnpm typecheck` as appropriate for the workspaces affected.

## Parity across surfaces

- **Bring a feature or a fix to every surface where it makes sense**: the site, and the Apple and Android apps on phones, tablets, computers, TVs and watches and in cars. Before finishing, check the counterpart of what you changed, such as Android Auto for CarPlay, or Android TV for Apple TV, and tell the user which surfaces you left out and why.
- **Don't make one surface plainer than the rest**, either to keep a change small or to match another surface that has less. Leave out a picture, a detail or an action only where the platform can't show it or it doesn't suit how the surface is used. The platform guides below name such exceptions, such as the text-only rows on Wear OS.

## Translations

- **Every string a reader sees is in every language the string catalog lists**, on the site and in the Apple and Android apps. [`TRANSLATIONS.md`](./TRANSLATIONS.md) has how a string is written, the words to use, and how the site's pages follow their language. The admin is in English alone.
- **Write a string in `shared/strings/catalog.json` in every language, then run `pnpm strings`.** The site reads the catalog directly. The generator writes Apple and Android strings, language lists and format locales. Commit the generated files with the catalog and never edit them by hand. Run `pnpm --filter @highforthis/shared test` to check translations, usage and generated files.

## Shared skills

- Keep one copy of each shared skill in [`.agents/skills/`](./.agents/skills/). Claude Code and Android Studio use relative symlinks to these files.
- Follow the platform guide below. For each skill that matches the task, read its `SKILL.md` and the relevant references, even if your agent doesn't discover skills automatically. Keep project rules and supported versions in force.
- Before adopting a new API or upgrading a dependency, check the current official documentation and release notes for availability and deprecations. The [refresh instructions](./README.md#shared-agent-skills) cover updates to the skills themselves.

## GraphQL server

- **Work in `graphql/` follows [`graphql/AGENTS.md`](./graphql/AGENTS.md)**. Read it before writing or reviewing anything that saves to the database or the uploads bucket: it lists the transaction and concurrency mistakes that reviews here keep finding.

## Apple apps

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
