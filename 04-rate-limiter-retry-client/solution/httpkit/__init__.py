"""httpkit: call partner APIs politely, with rate limiting and retries."""
from .client import HttpClient, Transport
from .clock import Clock, FakeClock, SystemClock
from .models import Limit, RateLimitExceeded, Response, TransportError
from .ratelimit import BucketRegistry, TokenBucket
from .retry import RetryPolicy, call_with_retry, is_retryable

__all__ = [
    "BucketRegistry",
    "Clock",
    "FakeClock",
    "HttpClient",
    "Limit",
    "RateLimitExceeded",
    "Response",
    "RetryPolicy",
    "SystemClock",
    "TokenBucket",
    "Transport",
    "TransportError",
    "call_with_retry",
    "is_retryable",
]
