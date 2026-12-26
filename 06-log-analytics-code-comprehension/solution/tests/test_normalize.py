import unittest

from logtool.normalize import endpoint_key, normalize_path

UUID_A = "123e4567-e89b-12d3-a456-426614174000"
UUID_B = "9b2c5d1e-7f3a-4c8d-8e21-0a1b2c3d4e5f"


class NormalizePathTests(unittest.TestCase):
    def test_query_string_fragment_and_trailing_slash_are_ignored(self):
        self.assertEqual(normalize_path("/orders?page=2&sort=asc"), "/orders")
        self.assertEqual(normalize_path("/search#results"), "/search")
        self.assertEqual(normalize_path("/orders/"), "/orders")
        self.assertEqual(normalize_path("/"), "/")
        self.assertEqual(normalize_path("/?x=1"), "/")

    def test_a_single_numeric_or_uuid_segment_is_replaced(self):
        self.assertEqual(normalize_path("/orders/1234"), "/orders/:id")
        self.assertEqual(normalize_path("/orders/1234/items"), "/orders/:id/items")
        self.assertEqual(normalize_path(f"/users/{UUID_A}"), "/users/:uuid")
        self.assertEqual(normalize_path(f"/users/{UUID_A.upper()}"), "/users/:uuid")
        self.assertEqual(endpoint_key("get", "/orders/5?x=1"), "GET /orders/:id")

    def test_every_numeric_segment_is_replaced(self):
        self.assertEqual(normalize_path("/orders/1/items/2"), "/orders/:id/items/:id")
        self.assertEqual(normalize_path("/a/1/b/22/c/333"), "/a/:id/b/:id/c/:id")

    def test_every_uuid_segment_is_replaced(self):
        path = f"/teams/{UUID_A}/members/{UUID_B}"
        self.assertEqual(normalize_path(path), "/teams/:uuid/members/:uuid")
        self.assertEqual(normalize_path(f"/users/{UUID_A}/orders/42"), "/users/:uuid/orders/:id")

    def test_segments_that_merely_contain_digits_are_kept(self):
        self.assertEqual(normalize_path("/v2/users/7"), "/v2/users/:id")
        self.assertEqual(normalize_path("/files/123abc"), "/files/123abc")
        self.assertEqual(normalize_path("/2fa/verify"), "/2fa/verify")
