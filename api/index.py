"""Single Vercel WSGI entry point for the Django endpoints."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
os.environ.setdefault("MILECAST_ENV", "production")

from dispatch.wsgi import application


def app(environ, start_response):
    # Some local proxies expose the rewrite destination as PATH_INFO.
    if environ.get("PATH_INFO") == "/api/index":
        from urllib.parse import parse_qs

        endpoint = parse_qs(environ.get("QUERY_STRING", "")).get("path", [""])[0]
        if endpoint in {"cities", "compare"}:
            environ["PATH_INFO"] = "/api/" + endpoint
    return application(environ, start_response)


__all__ = ["app"]
