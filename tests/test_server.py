import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import urlopen

from run import Handler, ThreadingHTTPServer, VERSION


class LocalServerTest(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join, 5)
        self.addCleanup(self.server.shutdown)
        self.origin = 'http://127.0.0.1:' + str(self.server.server_port)

    def test_serves_application_and_version(self):
        with urlopen(self.origin + '/', timeout=5) as response:
            self.assertIn('BOM Atölyesi', response.read().decode('utf-8'))
        with urlopen(self.origin + '/version.json', timeout=5) as response:
            self.assertEqual(json.load(response), {'version': VERSION})

    def test_serves_pdf_resources_and_extension_guide(self):
        paths = ['/vendor/pdfjs/pdf.mjs', '/vendor/pdfjs/pdf.worker.mjs', '/tarayici-yardimcisi.html']
        for path in paths:
            with self.subTest(path=path), urlopen(self.origin + path, timeout=5) as response:
                self.assertTrue(response.read())
                if path.endswith('.mjs'):
                    self.assertIn(response.headers.get_content_type(), ('text/javascript', 'application/javascript'))

    def test_project_root_is_outside_public_folder(self):
        for path in ['/run.py', '/VERSION', '/extension/manifest.json', '/.git/config', '/vendor/pdfjs/']:
            with self.subTest(path=path), self.assertRaises(HTTPError) as error:
                urlopen(self.origin + path, timeout=5)
            self.assertEqual(error.exception.code, 404)
