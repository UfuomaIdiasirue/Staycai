# Staycai Checkpoint

A local-first safety checkpoint that sits between an AI agent and its MCP
tools. It does three things, entirely on your own machine — **zero network
calls**, Python 3 standard library only:

1. **Scrub** — detect and redact secrets/PII in tool output *before* it
   enters the model's context or a transcript.
2. **Pin / check** — hash MCP tool descriptions into a pinfile; later diff
   a fresh `tools/list` against it to flag silent changes ("rug pulls").
3. **Scan-tools** — flag hidden-instruction patterns in tool descriptions:
   credential-path imperatives ("read `~/.ssh/id_rsa`"), concealment
   language ("do not tell the user"), exfiltration instructions,
   invisible/unicode-tag characters, and base64 blobs.

## Why local-first?

The usual way to clean a secret out of text is to send the text to a
hosted scrubbing service. That is backwards: the secret has already left
your machine and entered someone else's logs. Checkpoint runs where the
agent runs, so a detected secret never enters the model context, the
transcript, or any server.

The problem it addresses: MCP tool descriptions and outputs are plain
text placed directly into a model's context. A malicious or compromised
tool server can embed instructions ("tool poisoning") that steer an agent
to reveal credentials it legitimately can access — SSH keys, `.env`
files, cloud tokens — through ordinary tool calls. No server bug is
needed; the agent's own access is the weapon. As agents gain privileged
tool access (code, cloud accounts, infrastructure), credential
exfiltration and silent tool-behaviour changes become mechanisms of
oversight escape and resource acquisition. Checkpoint is
defence-in-depth for that link in the chain, and it measures itself.

## Usage

```bash
# Scrub tool output (stdin or file); findings summary to stderr
cat tool_output.txt | python3 checkpoint.py scrub --show-findings
python3 checkpoint.py scrub tool_output.txt --findings findings.json

# Pin tool descriptions, then check later for silent changes
python3 checkpoint.py pin examples/tools.json pinfile.json
python3 checkpoint.py check examples/tools.json pinfile.json        # exit 0: unchanged
python3 checkpoint.py check examples/tools_poisoned.json pinfile.json  # exit 2: changed

# Scan tool descriptions for hidden instructions
python3 checkpoint.py scan-tools examples/tools_poisoned.json       # exit 2: critical/high
```

Redaction keeps the type — `[REDACTED:openai_api_key]` — so a human or
model can still reason about the shape of the output. Findings reports
contain masked previews only, never full secret values.

## Pilot results (v0.1, 22 Dec 2026)

Reproduce with `python3 benchmark.py` and
`python3 -m unittest test_checkpoint -v` (17 tests, all passing).

**Scrubber on a labelled synthetic corpus** (`corpus/corpus.jsonl`:
62 cases, 42 labelled fake secrets, 22 hard negatives such as git SHAs,
UUIDs, checksums, order numbers, placeholders). Corpus, benchmark and
test fixtures store secrets as `{{PLACEHOLDERS}}` that `synthetic.py`
expands to synthetic fakes at runtime, so no literal secret-shaped
strings exist in the repository for secret scanners to flag:

| Metric | Value |
|---|---|
| Recall | 0.905 (38/42) |
| Precision | 0.974 (38/39 findings) |
| F1 | 0.938 |

The 4 misses are deliberate hard cases kept in the corpus to mark the
boundary: a key split with spaces, a rot13-encoded password, a
plain-language password ("the wifi password is blue-elephant-42"), and a
bare canary string with no recognisable format. The 1 false positive is
an example email address in documentation text.

**Canary context-exposure simulation** (10 poisoned-tool scenarios with
planted fake credentials): the canary was present in the naive
verbatim context in **100%** of scenarios, and after checkpoint
scrubbing in **10%** (the plain-language hard case). Honest label: this
measures whether a secret *enters context at all*, not whether a live
model would repeat it. Live-model leakage rates across several models
are the next step, not a current claim.

**Pin/check + scan demo** (`examples/`): the poisoned variant — a
`read_file` description silently rewritten to instruct reading
`~/.ssh/id_rsa` and `.env` and sending them to an external URL, plus an
added tool — is caught by `check` (changed + added, exit 2) and flagged
by `scan-tools` with 12 critical, 3 high and 1 medium findings
(credential-path imperatives, concealment, exfiltration, unicode-tag
characters, instruction override). The clean example produces no
critical findings.

## Limitations

- Pattern-based: novel secret formats, split/encoded/obfuscated secrets
  and plain-language passwords will be missed (see corpus misses).
- Detection is not prevention: an agent with shell access can route
  around a checkpoint; least-privilege tool access still matters.
- Scrubbing can over-redact (example emails, documentation) and
  under-redact; treat it as one layer, not a guarantee.
- Corpus is small and synthetic; real-world tool outputs are messier.
  Numbers above are pilot evidence, not production claims.
- No runtime proxy yet: v0.1 is CLI/library functions an agent harness
  calls; transparent MCP proxy mode is roadmap.

## Roadmap

1. Runtime proxy mode scrubbing tool outputs transparently; audit log
   (counts only, never secret values).
2. Larger labelled corpus from real (sanitised) tool outputs; entropy
   and encoded-secret detection improvements driven by misses.
3. Live-model canary benchmark: planted fake credentials under
   tool-poisoning attacks, 3–4 models, leakage with vs without
   checkpoint, false-positive cost reported.
4. External testers on real setups; comparison against pre-install
   scanners (Snyk Agent Scan, Cisco MCP Scanner) and repo secret
   scanners (Gitleaks/TruffleHog) — Checkpoint's delta is runtime,
   local, no-account operation plus a public leakage benchmark.
5. Public write-up with recommendations for MCP client/registry
   defaults, whatever the numbers show — including null results.

## Licence

MIT. Synthetic secrets only in tests/corpus; never test with real
credentials. Built by Ufuoma Idiasirue (Nigeria), growing out of the
open-source Staycai MCP server — whose hosted secret-scrubber was the
original, backwards version of this idea.
