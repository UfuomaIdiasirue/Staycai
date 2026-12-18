# Contributing to Staycai

Thank you for considering a contribution. Staycai welcomes bug reports, documentation, tests, ideas and new experiences.

## Before you start
1. Read [VISION.md](VISION.md) and [ROADMAP.md](ROADMAP.md).
2. Search existing issues and pull requests.
3. Discuss substantial features or architectural changes in an issue or discussion first.
4. Follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute
- Report reproducible bugs.
- Improve documentation and examples.
- Add or improve tests.
- Improve accessibility, reliability, performance or security.
- Propose and implement MCP tools or games.
- Improve installation and self-hosting instructions.

## Development setup
Staycai currently uses Node.js and Cloudflare Wrangler.

```bash
git clone https://github.com/UfuomaIdiasirue/Staycai.git
cd Staycai
npm install
npm test
npm run dev
```

Use a supported Node.js LTS release. Some features may require Cloudflare bindings or secrets; consult the README and configuration. Never commit credentials, API keys, tokens or personal data.

## Pull request process
1. Fork the repository and create a focused branch.
2. Make the smallest coherent change.
3. Add or update tests and documentation as appropriate.
4. Run `npm test` and relevant checks.
5. Open a pull request explaining the problem, solution, validation and any configuration or privacy impact.
6. Respond constructively to review feedback.

A maintainer may request changes, defer a proposal for discussion or close a contribution that does not fit the project. Avoid bundling unrelated changes.

## Code and documentation expectations
- Follow existing style and patterns.
- Validate external and agent-provided input.
- Handle errors clearly and avoid exposing secrets.
- Keep dependencies proportionate and explain new dependencies.
- Update documentation when behaviour, configuration or data handling changes.
- Do not claim a feature, test or security property that has not been verified.

## Security
Do not report exploitable vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md).

## Questions
Use GitHub Discussions if enabled, or open an issue with enough context for others to help.
