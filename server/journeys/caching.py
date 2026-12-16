"""Keep provider and trip locks separate because a trip loads several providers."""

import logging
from threading import Lock

from django.conf import settings
from django.core.cache import cache, caches
from redis.exceptions import RedisError

log = logging.getLogger(__name__)
_provider = [Lock() for _ in range(64)]
_trip = [Lock() for _ in range(64)]


def cached(key, ttl, load, *, provider=False):
    locks = _provider if provider else _trip
    with locks[hash(key) % len(locks)]:
        store = caches["shared"] if "shared" in settings.CACHES else cache
        try:
            value = store.get(key)
        except RedisError:
            log.warning("Shared cache unavailable, using local cache")
            store = cache
            value = store.get(key)
        if value is not None:
            return value
        value = load()
        try:
            store.set(key, value, ttl)
        except RedisError:
            log.warning("Shared cache write failed")
            cache.set(key, value, ttl)
        return value
