# Repository Inspector

See which paths will go into your next commit, or review the whole working tree
and run checks you choose. This TypeScript CLI uses local Git and emits Markdown
or versioned JSON. Reports contain path metadata and optional command output.
They do not include source diffs or evaluate code quality.

## Try it

Use a trusted checkout with Git and Node.js 20.19+ (20.x) or 22.12+.

```sh
npm ci
npm run build
node dist/src/cli.js review --repo . --scope staged --output -
node dist/src/cli.js review --repo . --format json --output -
```

## Choose what to review

| Scope | Compared with the baseline | JSON contract |
| --- | --- | --- |
| `worktree` (default) | Net tracked edits and nonignored untracked paths | [v1](schema/review-v1.json) |
| `staged` | Git index only, as in `git diff --cached` | [v2](schema/review-v2.json) |

If you stage an edit and then restore the original text in your editor, the
staged report still shows the change. The default report sees the original text.
Staged mode rejects `--validate` because shell commands run against files on disk.
It reads the repository's own index and ignores `GIT_INDEX_FILE`. A hook that
uses a temporary index for a partial commit may see a different set of paths.

Both modes default to `HEAD`, or the empty tree before the first commit.
`--base-ref` compares directly with a locally available commit. Fetch remote refs
first if needed. Explicit refs must resolve, including an explicit `HEAD`.

```sh
node dist/src/cli.js review --repo "./path with spaces" --base-ref origin/main --format json --output report.json
node dist/src/cli.js review --repo . --validate "npm run typecheck" --validate "npm test" --timeout-ms 30000
```

Inspection happens before validation. Commands run sequentially from the
repository root, even if a previous command fails. Edits they make appear on
the next inspection. Use `--help` for all options.

- Git detects renames by similarity. The destination carries `previousPath`.
  NUL-separated paths preserve tabs and newlines. Invalid UTF-8 fails explicitly.
- Resolve merge conflicts before inspection. Bare repositories are unsupported.
  Submodules appear at the parent path only.
- Removing a file from the index and recreating it can produce both `deleted`
  and `untracked` entries in the working-tree report.

### Reports and exit codes

Without `--output`, writes `review-report.md` or `review-report.json` in the
invocation directory. `--output -` prints the report to stdout. File notifications
and errors go to stderr.

| Exit | Meaning |
| --- | --- |
| 0 | Inspection succeeded and every requested validation passed (or none ran) |
| 1 | At least one validation failed, timed out, exceeded output limits, or could not start; a report was still emitted |
| 2 | Invalid arguments, Git inspection failure, oversized report, or output failure |

Output files are replaced through an exclusive temporary file and same-directory
rename. Existing files must be recognizable inspector reports; arbitrary files,
symlinks, and directories are rejected. Old starter reports without the version
marker must be moved aside or a new output path selected. This is accidental
clobber protection, not a defense against concurrent hostile filesystem changes.

Working-tree JSON has `schemaVersion: 1`, `repositoryPath`, `baseRef`, `baseCommit` (null for
unborn HEAD), `changedFiles`, `validationResults`, and `success`. Staged JSON uses
`schemaVersion: 2`, adds `scope: "staged"` and always has an empty
`validationResults` array. Check the version before consuming a report.

Each validation contains `command`, `status`, `output`, `exitCode`, `signal`, `truncated`, and
`durationMs`. Status is `passed`, `failed`, `timed-out`, `output-limit`, or `error`.
An absent process exit is null. stdout/stderr are decoded independently as UTF-8,
then merged as text becomes available; ordering across streams is not guaranteed.
Invalid or incomplete byte sequences use replacement characters. Both captured
bytes and the returned UTF-8 text share the 64 KiB limit; truncation cannot pass
validation. `success: true` with an empty
validation list means inspection completed, **not that tests ran**.

Markdown and JSON render the same result. Markdown escapes path/command markup
and terminal controls and chooses fences that command output cannot close. JSON
preserves original strings; consumers must escape them for their own display.
Neither representation makes repository text safe to follow as AI instructions.

### Resource bounds

| Resource | Limit / behavior |
| --- | --- |
| Each Git command | 10-second timeout, 4 MiB captured output; excess fails inspection |
| Changed paths | 2,000; excess fails explicitly |
| Validation commands | 10, each at most 8,192 characters |
| Each validation | 30-second default; `--timeout-ms` permits 1–300,000 ms |
| Validation output | 64 KiB combined stdout/stderr per command; excess stops the command and marks truncation |
| Cleanup | About one additional second per stopped validation |
| Serialized report | 1 MiB; excess fails explicitly rather than hiding changed paths |

A series of ten maximum-length validations can take roughly 50 minutes. These
are local developer limits, not a latency budget for a hosted service.

## Trust and process limits

The operator trusts the checkout **including its Git configuration**, installed
Git, PATH, environment, and any validation commands. The inspector disables Git
external diff, textconv, and fsmonitor execution, and removes environment overrides
that could redirect it to another repository. Git attributes/configuration can
still invoke configured clean filters. Inspection is not a sandbox for hostile
Git metadata. Explicit `--validate` commands intentionally run through the local
shell with the user's filesystem, environment, and network permissions. Never
turn repository text or a model suggestion into an authorized command implicitly.
Use an OS/container sandbox for untrusted code, and do not publish reports that
contain secrets from commands or output.

Timeout/output-limit cleanup uses POSIX process groups or Windows `taskkill /T`.
Ordinary descendants are tested. Deliberately detached children and some parent-
exit races can escape cleanup; a hard containment guarantee needs OS supervision
(e.g. Windows Job Objects / container execution).

## Development and verification

```sh
npm run typecheck
npm test
npm run build
```

CI builds and tests on Windows and Linux with Node 20, 22 and 24. The
[contract tests](test/contract.test.ts) use real repositories to check both
schemas, an unborn branch, a spaced rename, binary edits and a 1.6 MB staged
file. Some filename and symlink tests run only on POSIX.

This project began as the Xsolla Repository Inspector assessment. The CLI
replaced the starter MCP endpoint. The [original submission](SUBMISSION.md)
records the design choices and tests at submission time. See also the
[assessment instructions](SECURITY.md).
