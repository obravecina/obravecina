# ObraVecina

**ObraVecina — neighbors keep public works on track, one photo at a time**

An open-source civic participation plug-in for public works in Peru. Neighbors take photos from
fixed viewpoints and share their opinion without creating an account; the municipality moderates
and replies. The app is fully bilingual: it follows the browser language (Spanish if the browser is in Spanish, English otherwise), with a visible ES/EN switch and `?lang=es|en` links.

> Early stage. This repository uses demo data only.

## Principles

The non-negotiable rules live in the [constitution](.specify/memory/constitution.md) (in
Spanish): privacy first (faces and license plates are blurred on the phone before upload),
no accounts for neighbors, verifiable security, AI that assists but never decides, bilingual
Spanish/English with no hard-coded text, and a portable architecture that runs on AWS Amplify,
Google Cloud and Docker.

## Repository layout

| Folder                | Contents                                                      |
| --------------------- | ------------------------------------------------------------- |
| `apps/web`            | React + Vite PWA, with Spanish/English message catalogs       |
| `server`              | Hono API                                                      |
| `packages/domain`     | Business rules, no cloud dependencies                         |
| `packages/ports`      | Interfaces implemented by the adapters                        |
| `packages/adapters-*` | AWS, Google Cloud and local adapters (the only cloud SDK use) |
| `packages/edge-blur`  | On-device blurring of faces and license plates                |
| `migrations`          | SQL migrations with row-level security                        |
| `platform`            | Infrastructure per platform: AWS, Google Cloud and Docker     |
| `specs`               | Spec Kit specifications                                       |
| `tests`               | Database, end-to-end and blur-evaluation tests                |
| `tools/eslint`        | Local ESLint rule that blocks hard-coded UI text              |
| `docs/adr`            | Architecture decision records                                 |
| `docs/adaptadores.md` | How to choose and add adapters (in Spanish)                   |

## Development

Requirements: Node 24 and pnpm (via `corepack enable`).

```bash
pnpm install
pnpm lint        # ESLint (including the no-hard-coded-text rule) and Prettier
pnpm typecheck
pnpm test
pnpm --filter @obravecina/web dev
pnpm --filter @obravecina/server dev
```

### Adding UI text

Every user-facing string goes in both catalogs, `apps/web/src/i18n/es.ts` and
`apps/web/src/i18n/en.ts`, and is rendered with `t('key')`. Lint fails on hard-coded text in
components, and a test fails if the two catalogs don't have the same keys.

## Contributing

Changes go through pull requests and must pass CI. See the
[pull request template](.github/pull_request_template.md) and [SECURITY.md](SECURITY.md) for
reporting vulnerabilities privately.

## License

[Apache-2.0](LICENSE). This includes the ObraVecina icon, which is original work of the project.

### Credits

Typefaces, bundled with the app (latin subset) and licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org): Space Grotesk, Inter and Noto Sans Mono,
through the `@fontsource-variable/*` packages.
