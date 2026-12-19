import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import validator_spike as validator  # noqa: E402


class ValidatorMaskParityTests(unittest.TestCase):
    def test_mask_keeps_iso_dates_and_amounts_but_hides_accounts(self):
        masked = validator.mask("납부기한 2026-12-26 금액 123,450원 계좌 302-1234-5678-91")
        self.assertIn("2026-12-26", masked)
        self.assertIn("123,450원", masked)
        self.assertNotIn("302-1234-5678-91", masked)

    def test_mask_hides_korean_landline_and_service_numbers(self):
        masked = validator.mask("고객센터 1588-1234 대표전화 02-1234-5678")
        self.assertNotIn("1588-1234", masked)
        self.assertNotIn("02-1234-5678", masked)

    def test_mask_hides_mobile_rrn_and_email(self):
        masked = validator.mask("연락처 010-1234-5678 주민번호 900101-1234567 메일 someone@example.com")
        self.assertNotIn("010-1234-5678", masked)
        self.assertNotIn("900101-1234567", masked)
        self.assertNotIn("someone@example.com", masked)

    def test_validator_spike_script_passes(self):
        self.assertEqual(validator.main(), 0)


if __name__ == "__main__":
    unittest.main()
