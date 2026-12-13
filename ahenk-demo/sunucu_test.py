"""Sunucu testleri. Gemini'ye istek atılmaz.  Çalıştırma: python -I ahenk-demo/sunucu_test.py"""
import importlib.util
import json
import pathlib
import threading
import unittest
import urllib.error
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer

spec = importlib.util.spec_from_file_location("sunucu", pathlib.Path(__file__).with_name("sunucu.py"))
sunucu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sunucu)

ITEM = {"id": "z1", "name": "Polo", "category": "Üst", "color": "Siyah", "style": "Günlük", "seasons": ["Yaz"]}
REQUEST = {"message": "Ne giyeyim?", "items": [ITEM], "weather": "Sıcak"}
KEY = "x" * 39


def fake(ids):
    text = json.dumps({"yanit": "Polo giy.", "parcalar": ids})
    return lambda key, payload: {"candidates": [{"content": {"parts": [{"text": text}]}}]}


def failing(error):
    def call(key, payload):
        raise error
    return call


class Answer(unittest.TestCase):
    def test_unknown_and_repeated_ids_are_dropped(self):
        status, body = sunucu.answer(REQUEST, KEY, fake(["z9", "z1", "z1"]))
        self.assertEqual((status, body["parcalar"]), (200, ["z1"]))

    def test_without_key_nothing_is_sent(self):
        self.assertEqual(sunucu.answer(REQUEST, "", failing(AssertionError()))[0], 503)

    def test_bad_requests(self):
        for data in (None, {}, {**REQUEST, "message": "a" * 501}, {**REQUEST, "items": []}, {**REQUEST, "items": [{}]}):
            self.assertEqual(sunucu.answer(data, KEY, failing(AssertionError()))[0], 400, data)

    def test_extra_fields_do_not_leave(self):
        _, items, _, _ = sunucu.clean_request({**REQUEST, "items": [{**ITEM, "image": "data:x", "not": "gizli"}]})
        self.assertEqual(set(items[0]), {"id", "name", "category", "color", "style", "seasons"})

    def test_quota_timeout_and_garbage(self):
        quota = urllib.error.HTTPError("u", 429, "x", {}, None)
        self.assertEqual(sunucu.answer(REQUEST, KEY, failing(quota))[0], 429)
        self.assertEqual(sunucu.answer(REQUEST, KEY, failing(TimeoutError()))[0], 504)
        self.assertEqual(sunucu.answer(REQUEST, KEY, lambda k, p: {})[0], 502)


class Fallback(unittest.TestCase):
    def test_busy_model_falls_back_to_lite_once(self):
        asked = []

        def google(key, path, payload=None):
            asked.append(path)
            if payload is None:
                names = ("gemini-flash-latest", "gemini-flash-lite-latest", "gemini-9-flash")
                return {"models": [{"name": f"models/{n}", "supportedGenerationMethods": ["generateContent"]} for n in names]}
            if "gemini-flash-latest" in path:
                raise urllib.error.HTTPError("u", 503, "x", {}, None)
            return {"tamam": True}

        real, sunucu.request_google = sunucu.request_google, google
        real_model, sunucu.model = sunucu.model, "gemini-flash-latest"
        try:
            self.assertEqual(sunucu.call_gemini(KEY, {}), {"tamam": True})
        finally:
            sunucu.request_google = real
            sunucu.model, model_after = real_model, sunucu.model
        self.assertEqual(asked[-1], "models/gemini-flash-lite-latest:generateContent")
        self.assertEqual((len(asked), model_after), (3, "gemini-flash-latest"))


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(sunucu.Handler, directory=str(sunucu.DEMO))
        sunucu.Handler.log_message = lambda *args: None
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def status(self, path, data=None, headers=None):
        try:
            with urllib.request.urlopen(urllib.request.Request(self.base + path, data, headers or {}), timeout=5) as res:
                return res.status
        except urllib.error.HTTPError as err:
            return err.code

    def test_foreign_origin_and_form_posts_are_refused(self):
        json_type = {"Content-Type": "application/json"}
        self.assertEqual(self.status("/api/asistan", b"{}", {**json_type, "Origin": "https://ornek.com"}), 403)
        self.assertEqual(self.status("/api/asistan", b"a=1"), 403)
        self.assertEqual(self.status("/api/durum", headers={"Host": "ornek.com"}), 403)

    def test_key_file_is_not_served(self):
        for path in ("/gemini-anahtar.txt", "/../gemini-anahtar.txt", "/%2e%2e/gemini-anahtar.txt"):
            self.assertEqual(self.status(path), 404, path)
        self.assertEqual(self.status("/index.html"), 200)


if __name__ == "__main__":
    unittest.main()
