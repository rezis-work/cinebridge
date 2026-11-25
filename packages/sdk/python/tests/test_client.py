import hashlib
import hmac
import json
import unittest

from cinebridge_sdk import verify_cinebridge_webhook_signature


class TestCineBridgePythonSdk(unittest.TestCase):
    def test_verify_webhook_signature(self) -> None:
        secret = "whsec_cb_python_test"
        ts = 1764072000
        body = json.dumps({"id": "evt_py_1", "type": "developer.webhook.test"})
        sig = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
        header = f"t={ts},v1={sig}"

        self.assertTrue(
            verify_cinebridge_webhook_signature(
                body, secret, header, now_epoch_seconds=ts + 10
            )
        )
        self.assertFalse(
            verify_cinebridge_webhook_signature(
                body + "!", secret, header, now_epoch_seconds=ts + 10
            )
        )
        self.assertFalse(
            verify_cinebridge_webhook_signature(
                body, secret, header, now_epoch_seconds=ts + 900
            )
        )


if __name__ == "__main__":
    unittest.main()
