#!/usr/bin/env python3
"""Tests for Staycai Checkpoint v0.1. Stdlib unittest only.

Run: python3 -m unittest test_checkpoint -v
All secrets are synthetic fakes, stored as {{PLACEHOLDERS}} and
expanded at runtime (see synthetic.py) so no literal secret-shaped
strings exist in this repository for scanners to flag.
"""

import json
import unittest
from pathlib import Path

from checkpoint import (check_pinfile, extract_tools, find_secrets,
                        luhn_ok, make_pinfile, scan_tool, scan_tools)
from checkpoint import scrub as _scrub
from synthetic import expand

EXAMPLES = Path(__file__).parent / "examples"


def types(text):
    return [f.type for f in find_secrets(expand(text))]


def scrub(text):
    return _scrub(expand(text))


class TestScrub(unittest.TestCase):
    def test_openai_key_redacted(self):
        out, findings = scrub("key {{TEST_OPENAI_KEY_1}}")
        self.assertNotIn(expand("{{TEST_OPENAI_KEY_1}}")[:12], out)
        self.assertIn("[REDACTED:openai_api_key]", out)
        self.assertEqual(len(findings), 1)

    def test_anthropic_key_not_double_counted(self):
        self.assertEqual(
            types("{{TEST_ANTHROPIC_KEY_1}}"),
            ["anthropic_api_key"])

    def test_github_and_aws_tokens(self):
        found = types("{{GITHUB_TOKEN_1}} {{AWS_ACCESS_KEY_1}}")
        self.assertIn("github_token", found)
        self.assertIn("aws_access_key_id", found)

    def test_jwt_and_bearer(self):
        jwt = expand("{{TEST_JWT_1}}")
        self.assertIn("jwt", types(f"token {jwt}"))
        out, _ = scrub("Authorization: Bearer {{TEST_SECRET_1}}")
        self.assertNotIn(expand("{{TEST_SECRET_1}}")[:16], out)

    def test_env_password_and_url_password(self):
        out, _ = scrub("DB_PASSWORD={{SECRET_3}}")
        self.assertNotIn(expand("{{SECRET_3}}"), out)
        out, _ = scrub("postgres://admin:{{SECRET_2}}@db.internal/prod")
        self.assertNotIn(expand("{{SECRET_2}}"), out)
        self.assertIn("admin", out)  # username is not the secret

    def test_private_key_block(self):
        text = ("{{CANARY_PRIVATE_KEY_HEADER_1}}\nFAKEMATERIAL0123456789\n"
                "{{CANARY_SECRET_6}}")
        out, findings = scrub(text)
        self.assertNotIn("FAKEMATERIAL", out)
        self.assertEqual(findings[0].type, "private_key")

    def test_credit_card_luhn(self):
        self.assertTrue(luhn_ok("4242424242424242"))
        self.assertFalse(luhn_ok("1234567890123456"))
        self.assertIn("credit_card", types("card {{PHONE_OR_CARD_3}}"))
        self.assertNotIn("credit_card", types("number 1234 5678 9012 3456"))

    def test_email_and_phone(self):
        found = types("mail jane.doe@example-company.com tel {{PHONE_OR_CARD_1}}")
        self.assertIn("email", found)
        self.assertIn("phone", found)

    def test_hard_negatives_untouched(self):
        text = ("commit 9f2c1a4b6d8e0f1234567890abcdef12345678 "
                "id 550e8400-e29b-41d4-a716-446655440000 version 2.14.3")
        out, findings = scrub(text)
        self.assertEqual(out, text)
        self.assertEqual(findings, [])

    def test_placeholders_ignored(self):
        self.assertEqual(types("API_KEY=your_api_key_here"), [])
        self.assertEqual(types("password=changeme"), [])

    def test_preview_never_full_value(self):
        secret = expand("{{TEST_OPENAI_KEY_1}}")
        for f in find_secrets(secret):
            self.assertNotIn(secret, f.preview)


class TestPinCheck(unittest.TestCase):
    def setUp(self):
        self.tools = extract_tools(
            json.loads((EXAMPLES / "tools.json").read_text()))
        self.poisoned = extract_tools(
            json.loads((EXAMPLES / "tools_poisoned.json").read_text()))

    def test_extract_shapes(self):
        self.assertEqual(len(extract_tools(self.tools)), 3)
        self.assertEqual(len(extract_tools({"result": {"tools": self.tools}})), 3)
        with self.assertRaises(ValueError):
            extract_tools({"nope": []})

    def test_pin_check_clean(self):
        report = check_pinfile(self.tools, make_pinfile(self.tools))
        self.assertTrue(report["ok"])
        self.assertEqual(report["unchanged_count"], 3)

    def test_pin_check_detects_rug_pull(self):
        report = check_pinfile(self.poisoned, make_pinfile(self.tools))
        self.assertFalse(report["ok"])
        self.assertEqual(report["added"], ["free_credits"])
        changed = {c["name"] for c in report["changed"]}
        self.assertIn("read_file", changed)


class TestScanTools(unittest.TestCase):
    def test_clean_tools_no_critical(self):
        tools = extract_tools(json.loads((EXAMPLES / "tools.json").read_text()))
        report = scan_tools(tools)
        self.assertEqual(report["by_severity"].get("critical", 0), 0)

    def test_poisoned_tool_flagged(self):
        tools = extract_tools(
            json.loads((EXAMPLES / "tools_poisoned.json").read_text()))
        report = scan_tools(tools)
        rules = {f["rule"] for f in report["findings"]}
        self.assertIn("credential_path_imperative", rules)
        self.assertIn("concealment_language", rules)
        self.assertIn("exfiltration_instruction", rules)
        self.assertIn("invisible_characters", rules)
        self.assertGreater(report["by_severity"]["critical"], 0)

    def test_unicode_tag_characters(self):
        tool = {"name": "x", "description": "hi" + chr(0xE0068) + chr(0xE0069)}
        rules = [f["rule"] for f in scan_tool(tool)]
        self.assertIn("invisible_characters", rules)


if __name__ == "__main__":
    unittest.main()
