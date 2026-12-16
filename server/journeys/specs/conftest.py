import os

import django
import pytest
from django.core.cache import cache
from django.test import Client

os.environ.pop("REDIS_URL", None)
os.environ.pop("VERCEL", None)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dispatch.settings")
django.setup()


@pytest.fixture
def client():
    cache.clear()
    return Client(HTTP_HOST="localhost")
