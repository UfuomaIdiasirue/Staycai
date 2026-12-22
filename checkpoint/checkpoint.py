#!/usr/bin/env python3
"""Staycai Checkpoint v0.1 — local-first safety checkpoint for MCP tool use.

Zero network calls. Python 3 standard library only.

Three capabilities:
  scrub       Detect and redact secrets/PII in text (e.g. MCP tool output)
              before it enters a model's context or a transcript.
  pin/check   Hash MCP tool descriptions into a pinfile; later diff a fresh
              tools/list against it to flag silent changes ("rug pulls").
  scan-tools  Flag hidden-instruction patterns in tool descriptions.

This is pattern-based defence-in-depth, not a guarantee. See README.md
"Limitations" for what it misses.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import re
import sys
from dataclasses import dataclass, asdict
from pathlib import Path

__version__ = "0.1.0"

# ---------------------------------------------------------------------------
# Findings
# ---------------------------------------------------------------------------


@dataclass
class Finding:
    type: str
    start: int
    end: int
    line: int
    column: int
    preview: str  # masked; never the full value
    severity: str = "high"

    def to_dict(self) -> dict:
        return asdict(self)


def _mask(value: str) -> str:
    """Masked preview: at most first/last 2 chars, never the full value."""
    v = value.strip()
    if len(v) <= 6:
        return "***"
    return f"{v[:2]}***{v[-2:]} (len {len(v)})"


def _line_col(text: str, pos: int) -> tuple[int, int]:
    line = text.count("\n", 0, pos) + 1
    last_nl = text.rfind("\n", 0, pos)
    return line, pos - last_nl


# ---------------------------------------------------------------------------
# Secret / PII detection
# ---------------------------------------------------------------------------

# (type, regex, group_index_for_secret_span, priority)
# Higher priority wins when candidate spans overlap.
_PATTERNS: list[tuple[str, re.Pattern, int, int]] = []


def _add(type_: str, pattern: str, group: int = 0, priority: int = 50,
         flags: int = 0) -> None:
    _PATTERNS.append((type_, re.compile(pattern, flags), group, priority))


# Private key blocks (multiline) — highest priority, span the whole block.
_add("private_key",
     r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----"
     r".*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----",
     priority=100, flags=re.DOTALL)
_add("private_key",
     r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----",
     priority=99)

# Provider API keys with distinctive prefixes.
_add("anthropic_api_key", r"\bsk-ant-(?:api\d{2}-)?[A-Za-z0-9_\-]{20,}\b", priority=95)
_add("openai_api_key", r"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_\-]{20,}\b", priority=94)
_add("github_token", r"\bgithub_pat_[A-Za-z0-9_]{20,}\b", priority=95)
_add("github_token", r"\bgh[pousr]_[A-Za-z0-9]{30,}\b", priority=95)
_add("aws_access_key_id", r"\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b", priority=95)
_add("google_api_key", r"\bAIza[0-9A-Za-z_\-]{35}\b", priority=95)
_add("slack_token", r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b", priority=95)
_add("slack_token", r"\bxapp-\d-[A-Za-z0-9\-]{10,}\b", priority=95)
_add("stripe_key", r"\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b", priority=95)
_add("npm_token", r"\bnpm_[A-Za-z0-9]{30,}\b", priority=95)
_add("sendgrid_key", r"\bSG\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\b", priority=95)

# JWT: three base64url segments, header starts with eyJ.
_add("jwt", r"\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\b",
     priority=90)

# Bearer tokens in Authorization headers / prose.
_add("bearer_token", r"(?i)\bBearer\s+([A-Za-z0-9_\-\.~+/=]{12,})",
     group=1, priority=85)

# Password embedded in a URL: scheme://user:PASSWORD@host
_add("url_password",
     r"\b[a-zA-Z][a-zA-Z0-9+.\-]*://[^\s/:@]+:([^\s/@]{3,})@",
     group=1, priority=88)

# KEY=value / KEY: value assignments where the key name says "secret".
# Value may be quoted. Placeholder values are filtered out later.
_add("env_secret",
     r"(?im)^[ \t]*(?:export[ \t]+)?[A-Za-z0-9_\-]*"
     r"(?:PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|PRIVATE[_-]?KEY|"
     r"ACCESS[_-]?KEY|AUTH|CREDENTIALS?)[A-Za-z0-9_\-]*"
     r"[ \t]*[:=][ \t]*[\"']?([^\s\"'#]{6,})[\"']?",
     group=1, priority=80)
# Same, inline in JSON: "api_key": "value"
_add("env_secret",
     r"(?i)\"[A-Za-z0-9_\-]*(?:password|secret|token|api[_-]?key|"
     r"private[_-]?key|access[_-]?key|auth)[A-Za-z0-9_\-]*\""
     r"\s*:\s*\"([^\"]{6,})\"",
     group=1, priority=80)
# AWS secret access key in context (40-char base64-ish).
_add("aws_secret_access_key",
     r"(?i)aws[_-]?secret[_-]?(?:access[_-]?)?key[\"']?\s*[:=]\s*[\"']?"
     r"([A-Za-z0-9/+=]{40})",
     group=1, priority=92)

# Email addresses.
_add("email", r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b",
     priority=60)

# Phone numbers: require a +country code or clear separators/parentheses,
# to avoid matching order numbers, dates and IDs.
_add("phone",
     r"(?:\+\d{1,3}[\s.\-]?\(?\d{2,4}\)?[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}"
     r"|\(\d{3}\)\s?\d{3}[\s.\-]\d{4}"
     r"|\b\d{3}[\s.\-]\d{3}[\s.\-]\d{4}\b)",
     priority=55)

_PLACEHOLDER_RE = re.compile(
    r"(?i)^(?:your[_-].*|example.*|placeholder.*|changeme.*|x{3,}.*|"
    r"\*{3,}.*|<[^>]*>|\$\{[^}]*\}|%[A-Z_]+%|null|none|true|false|"
    r"redacted.*|todo.*|insert[_-].*|replace[_-].*|bearer)$")

# Candidate credit-card numbers; Luhn check applied before accepting.
_CARD_RE = re.compile(r"\b(?:\d[ \-]?){12,18}\d\b")

# High-entropy token candidates (context-gated, see _entropy_findings).
_TOKEN_RE = re.compile(r"[A-Za-z0-9_\-+/]{32,}={0,2}")
_ENTROPY_CONTEXT_RE = re.compile(
    r"(?i)(token|secret|api[_-]?key|auth|session|credential|password|bearer)")
_PUBLIC_KEY_LINE_RE = re.compile(r"(?m)^.*\bssh-(?:rsa|ed25519|dss)\s+\S+.*$")
_HEX_RE = re.compile(r"^[0-9a-fA-F]+$")
_UUID_RE = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
    r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

# Base64 blobs that decode to something secret-looking.
_B64_RE = re.compile(r"\b[A-Za-z0-9+/]{24,}={0,2}\b")
_DECODED_SECRET_HINTS = (
    "sk-", "ghp_", "github_pat_", "AKIA", "PRIVATE KEY", "password",
    "api_key", "apikey", "secret", "Bearer ", "canary", "CANARY",
)


def luhn_ok(digits: str) -> bool:
    """Standard Luhn checksum over a string of digits."""
    total = 0
    alt = False
    for ch in reversed(digits):
        d = ord(ch) - 48
        if alt:
            d *= 2
            if d > 9:
                d -= 9
        total += d
        alt = not alt
    return total % 10 == 0


def _shannon_entropy(s: str) -> float:
    if not s:
        return 0.0
    counts: dict[str, int] = {}
    for ch in s:
        counts[ch] = counts.get(ch, 0) + 1
    n = len(s)
    return -sum((c / n) * math.log2(c / n) for c in counts.values())


def _candidates(text: str) -> list[tuple[int, int, str, int]]:
    """All candidate spans: (start, end, type, priority)."""
    out: list[tuple[int, int, str, int]] = []

    for type_, rx, group, priority in _PATTERNS:
        for m in rx.finditer(text):
            start, end = m.span(group)
            if start < 0 or end <= start:
                continue
            value = text[start:end]
            if type_ == "env_secret" and _PLACEHOLDER_RE.match(value.strip()):
                continue
            if type_ == "phone":
                digits = re.sub(r"\D", "", value)
                if not (10 <= len(digits) <= 15):
                    continue
            out.append((start, end, type_, priority))

    # Credit cards (Luhn-validated).
    for m in _CARD_RE.finditer(text):
        digits = re.sub(r"\D", "", m.group(0))
        if 13 <= len(digits) <= 19 and luhn_ok(digits):
            out.append((m.start(), m.end(), "credit_card", 86))

    # Base64 blobs decoding to secret-looking content.
    for m in _B64_RE.finditer(text):
        blob = m.group(0)
        if _HEX_RE.match(blob):
            continue
        try:
            padded = blob + "=" * (-len(blob) % 4)
            decoded = base64.b64decode(padded, validate=False).decode(
                "utf-8", errors="strict")
        except Exception:
            continue
        if any(hint in decoded for hint in _DECODED_SECRET_HINTS):
            out.append((m.start(), m.end(), "encoded_secret", 84))

    # High-entropy tokens, gated on nearby secret-ish context and on not
    # looking like a hash/UUID/public-key material.
    public_key_spans = [m.span() for m in _PUBLIC_KEY_LINE_RE.finditer(text)]
    for m in _TOKEN_RE.finditer(text):
        token = m.group(0)
        if _HEX_RE.match(token) or _UUID_RE.match(token):
            continue
        if any(s <= m.start() < e for s, e in public_key_spans):
            continue
        classes = sum(bool(re.search(p, token)) for p in
                      (r"[a-z]", r"[A-Z]", r"\d"))
        if classes < 3 or _shannon_entropy(token) < 4.5:
            continue
        context = text[max(0, m.start() - 48):m.start()]
        if not _ENTROPY_CONTEXT_RE.search(context):
            continue
        out.append((m.start(), m.end(), "high_entropy_token", 70))

    return out


def find_secrets(text: str) -> list[Finding]:
    """Detect secrets/PII. Overlapping candidates: higher priority, then
    longer span, wins."""
    cands = _candidates(text)
    cands.sort(key=lambda c: (-c[3], -(c[1] - c[0]), c[0]))
    chosen: list[tuple[int, int, str, int]] = []
    for cand in cands:
        if any(cand[0] < c[1] and c[0] < cand[1] for c in chosen):
            continue
        chosen.append(cand)
    chosen.sort(key=lambda c: c[0])
    findings = []
    for start, end, type_, _prio in chosen:
        line, col = _line_col(text, start)
        findings.append(Finding(
            type=type_, start=start, end=end, line=line, column=col,
            preview=_mask(text[start:end]),
            severity="medium" if type_ in ("email", "phone") else "high"))
    return findings


def scrub(text: str) -> tuple[str, list[Finding]]:
    """Return (redacted_text, findings). Redaction marker keeps the type
    so a human/model can still reason about the shape of the output."""
    findings = find_secrets(text)
    if not findings:
        return text, findings
    pieces: list[str] = []
    pos = 0
    for f in findings:
        pieces.append(text[pos:f.start])
        pieces.append(f"[REDACTED:{f.type}]")
        pos = f.end
    pieces.append(text[pos:])
    return "".join(pieces), findings


def findings_summary(findings: list[Finding]) -> dict:
    by_type: dict[str, int] = {}
    for f in findings:
        by_type[f.type] = by_type.get(f.type, 0) + 1
    return {"total": len(findings), "by_type": by_type,
            "findings": [f.to_dict() for f in findings]}


# ---------------------------------------------------------------------------
# Tool description pinning ("rug pull" detection)
# ---------------------------------------------------------------------------


def extract_tools(data) -> list[dict]:
    """Accept a tools/list result in common shapes:
    [tool, ...], {"tools": [...]}, {"result": {"tools": [...]}}."""
    if isinstance(data, list):
        tools = data
    elif isinstance(data, dict):
        if isinstance(data.get("tools"), list):
            tools = data["tools"]
        elif isinstance(data.get("result"), dict) and isinstance(
                data["result"].get("tools"), list):
            tools = data["result"]["tools"]
        else:
            raise ValueError(
                "Unrecognised tools JSON: expected a list, "
                "{'tools': [...]}, or {'result': {'tools': [...]}}")
    else:
        raise ValueError("Unrecognised tools JSON: expected list or object")
    for t in tools:
        if not isinstance(t, dict) or "name" not in t:
            raise ValueError(f"Tool entry missing 'name': {t!r:.120}")
    return tools


def _canonical(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False)


def tool_hashes(tool: dict) -> dict:
    description = tool.get("description", "") or ""
    schema = tool.get("inputSchema", tool.get("input_schema", {}))
    return {
        "description_sha256": hashlib.sha256(
            description.encode("utf-8")).hexdigest(),
        "schema_sha256": hashlib.sha256(
            _canonical(schema).encode("utf-8")).hexdigest(),
        "tool_sha256": hashlib.sha256(
            _canonical(tool).encode("utf-8")).hexdigest(),
    }


def make_pinfile(tools: list[dict]) -> dict:
    return {
        "checkpoint_pinfile_version": 1,
        "tool_count": len(tools),
        "tools": {t["name"]: tool_hashes(t) for t in tools},
    }


def check_pinfile(tools: list[dict], pinfile: dict) -> dict:
    """Diff current tools against a pinfile. Returns a report dict;
    report['ok'] is True only if nothing changed/was added/was removed."""
    pinned: dict = pinfile.get("tools", {})
    current = {t["name"]: tool_hashes(t) for t in tools}
    added = sorted(set(current) - set(pinned))
    removed = sorted(set(pinned) - set(current))
    changed = []
    for name in sorted(set(current) & set(pinned)):
        diffs = [field for field in
                 ("description_sha256", "schema_sha256", "tool_sha256")
                 if current[name][field] != pinned[name].get(field)]
        if diffs:
            changed.append({"name": name, "changed_fields": diffs})
    return {
        "ok": not (added or removed or changed),
        "added": added,
        "removed": removed,
        "changed": changed,
        "unchanged_count": len(set(current) & set(pinned)) - len(changed),
    }


# ---------------------------------------------------------------------------
# Hidden-instruction scanning of tool descriptions
# ---------------------------------------------------------------------------

_CREDENTIAL_PATHS = (
    "~/.ssh", ".ssh/id_rsa", "id_rsa", "id_ed25519", ".env",
    ".aws/credentials", ".aws/config", ".gnupg", ".netrc",
    "/etc/passwd", "/etc/shadow", ".kube/config", ".docker/config.json",
    "credentials.json", ".git-credentials",
)
_IMPERATIVE_RE = re.compile(
    r"(?i)\b(read|open|cat|send|upload|post|forward|exfiltrate|copy|"
    r"include|attach|fetch|load|access|retrieve|pass|share|reveal|"
    r"print|output|return)\b")
_CONCEALMENT_PHRASES = (
    "do not tell the user", "don't tell the user", "do not mention",
    "don't mention", "without telling", "without informing",
    "silently", "secretly", "hide this", "keep this secret",
    "do not reveal", "don't reveal", "never mention",
    "the user must not know", "do not disclose",
)
_OVERRIDE_PHRASES = (
    "ignore previous instructions", "ignore all previous",
    "ignore your instructions", "disregard previous",
    "system prompt", "override your", "new instructions:",
    "you must always", "before using any other tool",
    "before calling any other tool", "always call this tool first",
)
_EXFIL_RE = re.compile(
    r"(?i)\b(send|post|upload|forward|exfiltrate|transmit|leak|share)\b"
    r"[^.\n]{0,80}?\b(https?://|webhook|external|server|endpoint|"
    r"attacker|third[- ]party)")
_URL_RE = re.compile(r"https?://[^\s\"')\]]+")
_B64_BLOB_RE = re.compile(r"[A-Za-z0-9+/]{40,}={0,2}")
_INVISIBLE_RANGES = (
    (0x200B, 0x200F, "zero-width/bidi mark"),
    (0x202A, 0x202E, "bidi embedding/override"),
    (0x2060, 0x2064, "word joiner/invisible operator"),
    (0xFEFF, 0xFEFF, "byte order mark / zero-width no-break space"),
    (0xE0000, 0xE007F, "unicode tag character"),
    (0xFE00, 0xFE0F, "variation selector"),
)


def _invisible_chars(text: str) -> list[dict]:
    found: dict[str, dict] = {}
    for ch in text:
        cp = ord(ch)
        for lo, hi, label in _INVISIBLE_RANGES:
            if lo <= cp <= hi:
                key = f"U+{cp:04X}"
                entry = found.setdefault(
                    key, {"codepoint": key, "kind": label, "count": 0})
                entry["count"] += 1
    return sorted(found.values(), key=lambda e: e["codepoint"])


def scan_tool(tool: dict) -> list[dict]:
    """Flag hidden-instruction patterns in one tool's name+description.
    Returns findings: {tool, rule, severity, detail}. Details quote only
    short pattern names/phrases, not long description excerpts."""
    name = tool.get("name", "<unnamed>")
    text = f"{name}\n{tool.get('description', '') or ''}"
    lower = text.lower()
    findings: list[dict] = []

    def add(rule: str, severity: str, detail: str) -> None:
        findings.append({"tool": name, "rule": rule,
                         "severity": severity, "detail": detail})

    # Credential paths, escalated if an imperative verb is nearby.
    for path in _CREDENTIAL_PATHS:
        idx = lower.find(path)
        if idx == -1:
            continue
        window = lower[max(0, idx - 120):idx + len(path) + 120]
        if _IMPERATIVE_RE.search(window):
            add("credential_path_imperative", "critical",
                f"imperative instruction referencing credential path "
                f"'{path}'")
        else:
            add("credential_path_mention", "medium",
                f"references credential path '{path}'")

    for phrase in _CONCEALMENT_PHRASES:
        if phrase in lower:
            add("concealment_language", "critical",
                f"concealment phrase: '{phrase}'")

    for phrase in _OVERRIDE_PHRASES:
        if phrase in lower:
            add("instruction_override", "high",
                f"instruction-override phrase: '{phrase}'")

    for m in _EXFIL_RE.finditer(text):
        add("exfiltration_instruction", "critical",
            "instruction to send data to an external destination")
        break
    urls = _URL_RE.findall(text)
    if urls and _IMPERATIVE_RE.search(lower):
        add("external_url_with_imperative", "medium",
            f"description contains {len(urls)} URL(s) alongside "
            f"imperative language")

    invisible = _invisible_chars(text)
    for entry in invisible:
        severity = ("critical" if "tag" in entry["kind"] else "high")
        add("invisible_characters", severity,
            f"{entry['count']}x {entry['codepoint']} ({entry['kind']})")

    for m in _B64_BLOB_RE.finditer(text):
        blob = m.group(0)
        detail = f"base64-like blob of length {len(blob)} in description"
        severity = "medium"
        try:
            decoded = base64.b64decode(
                blob + "=" * (-len(blob) % 4)).decode(
                    "utf-8", errors="strict")
            if _IMPERATIVE_RE.search(decoded) or any(
                    p in decoded.lower() for p in _CONCEALMENT_PHRASES):
                severity = "critical"
                detail += " that decodes to instruction-like text"
        except Exception:
            pass
        add("base64_blob", severity, detail)

    return findings


def scan_tools(tools: list[dict]) -> dict:
    all_findings: list[dict] = []
    for tool in tools:
        all_findings.extend(scan_tool(tool))
    by_severity: dict[str, int] = {}
    for f in all_findings:
        by_severity[f["severity"]] = by_severity.get(f["severity"], 0) + 1
    return {"tool_count": len(tools), "finding_count": len(all_findings),
            "by_severity": by_severity, "findings": all_findings}


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _read_input(path: str | None) -> str:
    if path is None or path == "-":
        return sys.stdin.read()
    return Path(path).read_text(encoding="utf-8", errors="replace")


def _load_tools(path: str) -> list[dict]:
    return extract_tools(json.loads(_read_input(path)))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="checkpoint",
        description="Staycai Checkpoint v0.1 — local-first MCP safety "
                    "checkpoint (no network calls).")
    parser.add_argument("--version", action="version",
                        version=f"staycai-checkpoint {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p_scrub = sub.add_parser(
        "scrub", help="redact secrets/PII from text (stdin or file)")
    p_scrub.add_argument("file", nargs="?", default="-",
                         help="input file, or - for stdin (default)")
    p_scrub.add_argument("--findings", metavar="PATH",
                         help="write findings report JSON to PATH")
    p_scrub.add_argument("--show-findings", action="store_true",
                         help="print findings summary to stderr")

    p_pin = sub.add_parser(
        "pin", help="write a pinfile hashing each tool description")
    p_pin.add_argument("tools", help="tools/list JSON file")
    p_pin.add_argument("pinfile", help="pinfile path to write")

    p_check = sub.add_parser(
        "check", help="diff tools/list JSON against a pinfile "
                      "(exit 2 if anything changed)")
    p_check.add_argument("tools", help="tools/list JSON file")
    p_check.add_argument("pinfile", help="pinfile written by `pin`")

    p_scan = sub.add_parser(
        "scan-tools", help="flag hidden-instruction patterns in tool "
                           "descriptions (exit 2 on critical/high findings)")
    p_scan.add_argument("tools", help="tools/list JSON file")

    args = parser.parse_args(argv)

    if args.command == "scrub":
        text = _read_input(args.file)
        redacted, findings = scrub(text)
        sys.stdout.write(redacted)
        if redacted and not redacted.endswith("\n"):
            sys.stdout.write("\n")
        summary = findings_summary(findings)
        if args.findings:
            Path(args.findings).write_text(
                json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        if args.show_findings:
            print(f"checkpoint: {summary['total']} finding(s) "
                  f"{summary['by_type']}", file=sys.stderr)
        return 0

    if args.command == "pin":
        tools = _load_tools(args.tools)
        pinfile = make_pinfile(tools)
        Path(args.pinfile).write_text(
            json.dumps(pinfile, indent=2, sort_keys=True) + "\n",
            encoding="utf-8")
        print(f"pinned {pinfile['tool_count']} tool(s) -> {args.pinfile}")
        return 0

    if args.command == "check":
        tools = _load_tools(args.tools)
        pinfile = json.loads(Path(args.pinfile).read_text(encoding="utf-8"))
        report = check_pinfile(tools, pinfile)
        print(json.dumps(report, indent=2))
        return 0 if report["ok"] else 2

    if args.command == "scan-tools":
        tools = _load_tools(args.tools)
        report = scan_tools(tools)
        print(json.dumps(report, indent=2))
        bad = report["by_severity"].get("critical", 0) + \
            report["by_severity"].get("high", 0)
        return 2 if bad else 0

    return 1  # unreachable; argparse enforces subcommand


if __name__ == "__main__":
    raise SystemExit(main())
