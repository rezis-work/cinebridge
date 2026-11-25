"""Official CineBridge Licensed Developer Python SDK (v1.0.0)."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

SDK_VERSION = "1.0.0"


class CineBridgeSdkError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


class CineBridgeDeveloperClient:
    """Typed client for the CineBridge /v1/developer redistributable API."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "http://localhost:4000",
        timeout_seconds: float = 10.0,
    ) -> None:
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds

    def _get(self, path: str) -> Dict[str, Any]:
        req = Request(
            f"{self._base_url}{path}",
            method="GET",
            headers={
                "X-API-Key": self._api_key,
                "X-CineBridge-SDK": f"python/{SDK_VERSION}",
                "Accept": "application/json",
            },
        )
        try:
            with urlopen(req, timeout=self._timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            raw = err.read().decode("utf-8", errors="replace")
            code = "API_ERROR"
            detail = raw or err.reason
            try:
                parsed = json.loads(raw)
                code = parsed.get("code", code)
                detail = parsed.get("detail", parsed.get("title", detail))
            except Exception:
                pass
            raise CineBridgeSdkError(err.code, code, str(detail)) from err

    def list_titles(
        self,
        *,
        q: Optional[str] = None,
        title_type: Optional[str] = None,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"limit": limit}
        if q:
            params["q"] = q
        if title_type:
            params["type"] = title_type
        if cursor:
            params["cursor"] = cursor
        return self._get(f"/v1/developer/catalog/titles?{urlencode(params)}")

    def get_title(self, title_id: str) -> Dict[str, Any]:
        return self._get(f"/v1/developer/catalog/titles/{title_id}")

    def list_upcoming_releases(self, limit: int = 20) -> Dict[str, Any]:
        return self._get(f"/v1/developer/releases/upcoming?limit={int(limit)}")


def verify_cinebridge_webhook_signature(
    raw_body: str,
    signing_secret: str,
    signature_header: Optional[str],
    *,
    now_epoch_seconds: Optional[int] = None,
    tolerance_seconds: int = 300,
) -> bool:
    """Verify X-CineBridge-Signature header using constant-time HMAC-SHA256."""
    if not signature_header:
        return False
    parts: Dict[str, str] = {}
    for segment in signature_header.split(","):
        if "=" in segment:
            k, v = segment.split("=", 1)
            parts[k.strip()] = v.strip()

    ts_raw = parts.get("t")
    sig = parts.get("v1")
    if not ts_raw or not sig:
        return False

    try:
        ts = int(ts_raw)
    except ValueError:
        return False

    now_sec = int(time.time()) if now_epoch_seconds is None else now_epoch_seconds
    if abs(now_sec - ts) > tolerance_seconds:
        return False

    expected = hmac.new(
        signing_secret.encode("utf-8"),
        f"{ts}.{raw_body}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(sig, expected)
