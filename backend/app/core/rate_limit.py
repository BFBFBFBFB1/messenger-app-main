"""Простой in-memory rate limiter (достаточно для MVP ~100 users)."""

import time
from collections import defaultdict
from threading import Lock


class RateLimiter:
    """Считает запросы по ключу (IP или connection id) в окне времени."""

    def __init__(self, max_calls: int, window_seconds: float) -> None:
        self.max_calls = max_calls
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = defaultdict(list)
        self._lock = Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            cutoff = now - self.window_seconds
            self._hits[key] = [t for t in hits if t > cutoff]
            if len(self._hits[key]) >= self.max_calls:
                return False
            self._hits[key].append(now)
            return True

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)


# 10 попыток login/register в минуту с одного IP
auth_limiter = RateLimiter(max_calls=10, window_seconds=60)

# 30 WS-событий в секунду на одно соединение (typing не должен спамить)
ws_event_limiter = RateLimiter(max_calls=30, window_seconds=1)
