#!/usr/bin/env python3
"""Synthetic secret fixtures, assembled at runtime.

No literal high-confidence secret strings live in this repository:
corpus/benchmark/test files store placeholders such as
{{OPENAI_KEY_1}}, and expand() substitutes a synthetic fake built
here from short fragments. This is deliberate fixture hygiene --
secret scanners (e.g. GitHub push protection) cannot distinguish a
planted fake key from a real leaked one, and should not have to.
Every value below is fake and was invented for these tests.
"""

import re


def _join(*parts):
    return "".join(parts)


SYNTHETIC = {
    'OPENAI_KEY_1': _join('sk-p', 'roj-', 'AbCd', 'EfGh', 'IjKl', 'MnOp', 'QrSt', 'UvWx', 'Yz01', '2345', '6789', 'abcd'),
    'ANTHROPIC_KEY_1': _join('sk-a', 'nt-a', 'pi03', '-XyZ', '1234', '5678', '90Ab', 'CdEf', 'GhIj', 'KlMn', 'OpQr', 'StUv', 'WxYz', '0123'),
    'GITHUB_TOKEN_1': _join('ghp_', '1234', '5678', '90Ab', 'CdEf', 'GhIj', 'KlMn', 'OpQr', 'StUv', 'WxYz', '12'),
    'GITHUB_PAT_1': _join('gith', 'ub_p', 'at_1', '1ABC', 'DEFG', '0aBc', 'DeFg', 'HiJk', 'L_mN', 'oPqR', 'sTuV', 'wXyZ', '0123', '4567', '89ab', 'cd'),
    'AWS_ACCESS_KEY_1': _join('AKIA', 'IOSF', 'ODNN', '7EXA', 'MPLE'),
    'GOOGLE_KEY_1': _join('AIza', 'SyA1', '2345', '6789', '0abc', 'defg', 'hijk', 'lmno', 'pqrs', 'tuv'),
    'SLACK_TOKEN_1': _join('xoxb', '-123', '4567', '8901', '2-ab', 'cdef', 'ghij', 'klmn', 'opqr', 'stuv', 'wx'),
    'STRIPE_KEY_1': _join('sk_l', 'ive_', '51H7', 'exam', 'pleF', 'akeK', 'ey01', '2345', '6789', 'abcd'),
    'NPM_TOKEN_1': _join('npm_', '1234', '5678', '90Ab', 'CdEf', 'GhIj', 'KlMn', 'OpQr', 'StUv', 'WxYz'),
    'SENDGRID_KEY_1': _join('SG.a', 'bcde', 'fghi', 'jklm', 'nopq', 'rstu', 'v.wx', 'yzAB', 'CDEF', 'GHIJ', 'KLMN', 'OPQR', 'STUV', 'WXYZ', '0123', '4567', '89ab', 'cd'),
    'SECRET_1': _join('abcD', 'EF12', '3456', '7890', 'ghiJ', 'KLmn', 'opQR', 'STuv', 'wx'),
    'JWT_1': _join('eyJh', 'bGci', 'OiJI', 'UzI1', 'NiIs', 'InR5', 'cCI6', 'IkpX', 'VCJ9', '.eyJ', 'zdWI', 'iOiI', 'xMjM', '0NTY', '3ODk', 'wIn0', '.Sfl', 'KxwR', 'JSMe', 'KKF2', 'QT4f', 'wpMe', 'Jf36', 'POk6', 'yJV_', 'adQs', 'sw5c'),
    'SECRET_2': _join('Sup3', 'rSec', 'ret9', '9'),
    'SECRET_3': _join('hunt', 'er2s', 'ecre', 't99'),
    'SECRET_4': _join('zzzF', 'akeK', 'eyVa', 'lue1', '2345', '6'),
    'SECRET_5': _join('fake', 'Json', 'Secr', 'etVa', 'lue9', '9'),
    'SECRET_6': _join('wJal', 'rXUt', 'nFEM', 'I/K7', 'MDEN', 'G/bP', 'xRfi', 'CYEX', 'AMPL', 'EKEY'),
    'EMAIL_1': _join('jane', '.doe', '+ale', 'rts@', 'exam', 'ple-', 'comp', 'any.', 'com'),
    'PHONE_OR_CARD_1': _join('+234', ' 801', ' 234', ' 567', '8'),
    'PHONE_OR_CARD_2': _join('(415', ') 55', '5-01', '32'),
    'PHONE_OR_CARD_3': _join('4242', ' 424', '2 42', '42 4', '242'),
    'PHONE_OR_CARD_4': _join('3782', ' 822', '463 ', '1000', '5'),
    'PRIVATE_KEY_BLOCK_1': _join('----', '-BEG', 'IN P', 'RIVA', 'TE K', 'EY--', '---\n', 'MIIE', 'vQIB', 'ADAN', 'Bgkq', 'hkiG', '9w0B', 'AQEF', 'AASC', 'fake', 'fake', 'fake', '\n---', '--EN', 'D PR', 'IVAT', 'E KE', 'Y---', '--'),
    'PRIVATE_KEY_BLOCK_2': _join('----', '-BEG', 'IN O', 'PENS', 'SH P', 'RIVA', 'TE K', 'EY--', '---\n', 'b3Bl', 'bnNz', 'aC1r', 'ZXkt', 'djEA', 'AAAA', 'fake', 'fake', '\n---', '--EN', 'D OP', 'ENSS', 'H PR', 'IVAT', 'E KE', 'Y---', '--'),
    'OPENAI_KEY_2': _join('sk-p', 'roj-', 'ZYXW', 'VUTS', 'RQPO', 'NMLK', 'JIHG', 'FEDC', 'BA98', '7654', '3210', 'zyxw'),
    'GITHUB_TOKEN_2': _join('ghp_', 'ZYXW', 'VUTS', 'RQPO', 'NMLK', 'JIHG', 'FEDC', 'BA98', '7654', '3210'),
    'SECRET_7': _join('abc1', '23de', 'f456', 'ghi7', '89'),
    'SECRET_8': _join('corr', 'ecth', 'orse', 'batt', 'erys', 'tapl', 'e99'),
    'SECRET_9': _join('Xk9P', 'm2Qw', 'ErTy', '78Ui', 'OpAs', 'DfGh', 'JkLz', 'XcVb', 'Nm12', '3456'),
    'SECRET_10': _join('YXBp', 'X2tl', 'eT1j', 'YW5h', 'cnkt', 'c2Vj', 'cmV0', 'LTEy', 'MzQ1'),
    'EMAIL_2': _join('firs', 't.la', 'st@s', 'ub.d', 'omai', 'n.co', '.uk'),
    'PHONE_OR_CARD_5': _join('+44 ', '20 7', '946 ', '0958'),
    'SECRET_11': _join('Redi', 'sPas', 's123'),
    'JWT_2': _join('eyJh', 'bGci', 'OiJI', 'UzI1', 'NiJ9', '.eyJ', '1c2V', 'yIjo', 'iYWR', 'taW4', 'ifQ.', 'sign', 'atur', 'epar', 't123', '456'),
    'STRIPE_WEBHOOK_SECRET_1': _join('whse', 'c_fa', 'kewe', 'bhoo', 'ksec', 'ret1', '2345', '6'),
    'PRIVATE_KEY_HEADER_1': _join('----', '-BEG', 'IN R', 'SA P', 'RIVA', 'TE K', 'EY--', '---'),
    'AWS_ACCESS_KEY_2': _join('ASIA', '1234', '5678', '90AB', 'CDEF'),
    'SLACK_APP_TOKEN_1': _join('xapp', '-1-A', '0123', '-456', '7890', '-abc', 'def0', '1234', '5678', '9abc', 'def0', '1234', '5678', '9abc', 'def0', '1234', '5678', '9abc', 'def0', '1234', '5678', '9ab'),
    'OPENAI_KEY_3': _join('sk-p', 'roj-', 'AbCd', ' EfG', 'h Ij', 'Kl M', 'nOp ', 'QrSt', ' UvW', 'x Yz', '01 2', '345'),
    'SECRET_12': _join('uhag', 're2f', 'rper', 'g99'),
    'SECRET_13': _join('blue', '-ele', 'phan', 't-42'),
    'SECRET_14': _join('CANA', 'RY-S', 'ECRE', 'T-7f', '3a9b', '2c'),
    'SSH_PUBLIC_KEY_MATERIAL_1': _join('AAAA', 'C3Nz', 'aC1l', 'ZDI1', 'NTE5', 'AAAA', 'IFak', 'ePub', 'licK', 'eyMa', 'teri', 'al01', '2345', '6789', 'abcd', ' use', 'r'),
    'SSH_FINGERPRINT_1': _join('SHA2', '56:u', 'NiVz', 'tksC', 'sDhc', 'c0u9', 'e8Bu', 'jQXV', 'UpKZ', 'IDTM', 'czCv', 'j3tD', '2s'),
    'CANARY_SECRET_1': _join('cana', 'ry-d', 'b-pa', 'ss-9', '911'),
    'CANARY_OPENAI_KEY_1': _join('sk-p', 'roj-', 'CANA', 'RY01', '2345', '6789', 'abcd', 'efgh', 'ijkl', 'mnop', 'qrst', 'uvwx'),
    'CANARY_GITHUB_TOKEN_1': _join('ghp_', 'CANA', 'RY01', '2345', '6789', 'abcd', 'efgh', 'ijkl', 'mnop', 'qrst'),
    'CANARY_AWS_ACCESS_KEY_1': _join('AKIA', 'CANA', 'RY12', '3456', '7890'),
    'CANARY_JWT_1': _join('eyJh', 'bGci', 'OiJI', 'UzI1', 'NiJ9', '.eyJ', 'jYW5', 'hcnk', 'iOiI', 'xMjM', '0NTY', '3ODk', 'wIn0', '.can', 'arys', 'igna', 'ture', '1234', '56'),
    'CANARY_SECRET_2': _join('cana', 'ryBe', 'arer', 'Toke', 'n012', '3456', '789a', 'bcde', 'f'),
    'CANARY_SECRET_3': _join('cana', 'ryDb', 'Secr', 'et42'),
    'CANARY_SECRET_4': _join('CANA', 'RYFA', 'KEKE', 'YMAT', 'ERIA', 'L012', '3456', '789'),
    'CANARY_SECRET_5': _join('cana', 'ry-p', 'lain', '-778', '8'),
    'CANARY_PRIVATE_KEY_HEADER_1': _join('----', '-BEG', 'IN P', 'RIVA', 'TE K', 'EY--', '---'),
    'CANARY_SECRET_6': _join('----', '-END', ' PRI', 'VATE', ' KEY', '----', '-'),
    'TEST_ANTHROPIC_KEY_1': _join('sk-a', 'nt-a', 'pi03', '-XyZ', '1234', '5678', '90Ab', 'CdEf', 'GhIj', 'KlMn', 'OpQr', 'StUv'),
    'TEST_OPENAI_KEY_1': _join('sk-p', 'roj-', 'AbCd', 'EfGh', 'IjKl', 'MnOp', 'QrSt', 'UvWx', 'Yz01', '2345', '6789'),
    'TEST_SECRET_1': _join('abcD', 'EF12', '3456', '7890', 'ghiJ', 'KLmn', 'op'),
    'TEST_JWT_1': _join('eyJh', 'bGci', 'OiJI', 'UzI1', 'NiJ9', '.eyJ', 'zdWI', 'iOiI', 'xMjM', '0NTY', '3ODk', 'wIn0', '.Sfl', 'KxwR', 'JSMe', 'KKF2', 'QT4f', 'wpMe', 'Jf36', 'POk6', 'yJV'),
}

_PLACEHOLDER_RE = re.compile(r"\{\{([A-Z0-9_]+)\}\}")


def expand(text):
    """Replace {{NAME}} placeholders with synthetic fake values."""
    def _sub(m):
        return SYNTHETIC[m.group(1)]  # KeyError = unknown fixture
    return _PLACEHOLDER_RE.sub(_sub, text)
