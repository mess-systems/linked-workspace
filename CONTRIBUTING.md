# Contributing

Thanks for your interest in linked-workspace. The project is an early first version, so the most useful contributions right now are questions, edge cases and carefully scoped pull requests.

## Where to talk

| You have… | Use |
|---|---|
| A question or an idea | an issue |
| A bug or a concrete change | an issue first, then a pull request |
| A typo or an obviously broken link | a pull request directly |
| A security problem | not an issue: follow [SECURITY.md](SECURITY.md) |

## Developer Certificate of Origin

Every commit must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org/). By adding the sign-off you certify that you wrote the change, or otherwise have the right to submit it under the licence of this project.

Add the sign-off with `git commit -s`. It appends a line with your name and email:

```text
Signed-off-by: Jane Doe <jane@example.com>
```

Use a real name or a stable public handle, and an email you can be reached at. Pull requests with commits that lack a sign-off cannot be merged. To fix the last commit, run `git commit --amend -s`; for several commits, `git rebase --signoff main`.

## Language

The repository language is English (code, comments, documentation, commit messages and pull requests). Russian and Chinese belong only in localization catalogs and localized templates.

## Pull requests

1. One change per pull request, with a description of the problem it solves.
2. Keep examples fictional: use names under `mess.systems` and placeholders instead of addresses and secrets.
3. Update the documentation in the same pull request when behaviour changes.
4. A maintainer reviews every pull request; nothing is merged without a human approval.

## Publication checklist

Before you post an issue, a comment or a pull request, confirm that it contains none of:

- [ ] real internal hostnames, domains or zones;
- [ ] IP addresses, ports or network details of real networks (use [RFC 5737](https://www.rfc-editor.org/rfc/rfc5737) ranges if you need an example);
- [ ] secrets or anything that looks like one: tokens, keys, passwords, connection strings, real secret paths;
- [ ] real usernames, group names or email addresses of people or systems;
- [ ] details of an employer, clients or vendor contracts that are not already public;
- [ ] screenshots that show any of the above.

If you posted something sensitive by mistake, rotate it first, then ask a maintainer to remove it.

## Discussion rules

- Be specific and kind. Critique code and ideas, not people.
- One topic per thread.
- The maintainer decides and records the reasoning in the issue or pull request.

## Licence of contributions

Code contributions are licensed under [AGPL-3.0-only](LICENSE). Documentation contributions are licensed under [CC BY 4.0](LICENSE-docs).
