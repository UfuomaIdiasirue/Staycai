# Security policy

## Supported version
Security fixes are prioritised for the latest version on the default branch. A formal supported-release policy will be documented when established.

## Reporting a vulnerability
Do not publish exploitable vulnerability details in a public issue or pull request.

Use GitHub's **Report a vulnerability** feature in the repository Security tab when available. If unavailable, contact the repository owner privately through the contact details on the GitHub profile. Include a description, potential impact, safe reproduction details, affected version or commit, and any suggested mitigation.

Please allow maintainers reasonable time to investigate and coordinate a fix before public disclosure.

## Security guidance
- Never commit secrets, credentials, tokens or private keys.
- Keep Cloudflare secrets in the platform's secret store.
- Treat user- and agent-supplied content as untrusted input.
- Review dependencies and permissions before adding them.
- Avoid collecting or retaining personal data unless necessary and documented.
- Open-source review and automated tests do not prove a deployment is secure.

## Scope
This policy covers the Staycai source repository and project-controlled services. Third-party services and independently operated forks have their own policies.
