import os
import io
import json
import uuid
import unittest
import tempfile
import shutil

# Ensure offline mode for Hugging Face during tests
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

import sys
# Add backend directory to sys.path
backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from app import app, is_valid_uuid, get_safe_pdf_path
import app as app_module
from core.pdf_processor import create_chunks
from core.bm25 import tokenize_code_and_text, BM25Index
from core.reranker import rerank_and_expand


class SecurityAndApiTestCase(unittest.TestCase):
    """Automated security and functionality test suite for DocuMind AI."""

    @classmethod
    def setUpClass(cls):
        app.config["TESTING"] = True
        cls.client = app.test_client()

    def setUp(self):
        # Create an isolated temporary directory for uploads and registry during tests
        self.test_dir = tempfile.mkdtemp(prefix="documind_test_")
        self.orig_upload_dir = app_module.UPLOAD_DIR
        self.orig_registry_path = app_module.REGISTRY_PATH
        self.orig_conversations_path = app_module.CONVERSATIONS_PATH
        self.orig_documents = app_module.documents.copy()
        self.orig_conversations = app_module.conversations.copy()

        # Point app to test directory
        app_module.UPLOAD_DIR = self.test_dir
        app_module.REGISTRY_PATH = os.path.join(self.test_dir, "documents.json")
        app_module.CONVERSATIONS_PATH = os.path.join(self.test_dir, "conversations.json")
        app_module.documents.clear()
        app_module.conversations.clear()

    def tearDown(self):
        # Restore original paths and state
        app_module.UPLOAD_DIR = self.orig_upload_dir
        app_module.REGISTRY_PATH = self.orig_registry_path
        app_module.CONVERSATIONS_PATH = self.orig_conversations_path
        app_module.documents.clear()
        app_module.documents.update(self.orig_documents)
        app_module.conversations.clear()
        app_module.conversations.update(self.orig_conversations)

        if os.path.exists(self.test_dir):
            shutil.rmtree(self.test_dir, ignore_errors=True)

    # ==========================================
    # 1. SECURITY & PATH TRAVERSAL TESTS
    # ==========================================

    def test_uuid_validation_rejects_path_traversal(self):
        """Verify is_valid_uuid rejects path traversal strings and arbitrary input."""
        traversal_payloads = [
            "../../etc/passwd",
            "..\\..\\windows\\system32",
            "../../../backend/app.py",
            "4db30d4e-cfe9-475b-8c45-48183f160346/../../etc/passwd",
            "4db30d4e-cfe9-475b-8c45-48183f160346; rm -rf /",
            "",
            None,
            12345,
            "not-a-valid-uuid"
        ]
        for payload in traversal_payloads:
            self.assertFalse(
                is_valid_uuid(payload),
                f"Payload '{payload}' should have been rejected as an invalid UUID."
            )

    def test_uuid_validation_accepts_valid_uuid(self):
        """Verify is_valid_uuid accepts genuine UUIDv4."""
        valid_id = str(uuid.uuid4())
        self.assertTrue(is_valid_uuid(valid_id))

    def test_safe_pdf_path_traversal_protection(self):
        """Verify get_safe_pdf_path returns None on traversal attempts."""
        self.assertIsNone(get_safe_pdf_path("../../etc/passwd"))
        self.assertIsNone(get_safe_pdf_path("invalid-uuid"))

        valid_id = str(uuid.uuid4())
        safe_path = get_safe_pdf_path(valid_id)
        self.assertIsNotNone(safe_path)
        self.assertTrue(safe_path.endswith(f"{valid_id}.pdf"))

    def test_view_pdf_path_traversal_route(self):
        """Verify route GET /api/documents/<id>/pdf returns 400 on traversal attempts."""
        res = self.client.get("/api/documents/../../etc/passwd/pdf")
        self.assertIn(res.status_code, [400, 404])

        res = self.client.get("/api/documents/nonexistent-id/pdf")
        self.assertEqual(res.status_code, 400)
        self.assertIn("Invalid document ID", res.get_json().get("error", ""))

    def test_view_pdf_nonexistent_valid_uuid_returns_404(self):
        """Verify route returns 404 without leaking server path when UUID is not in registry."""
        fake_uuid = str(uuid.uuid4())
        res = self.client.get(f"/api/documents/{fake_uuid}/pdf")
        self.assertEqual(res.status_code, 404)
        self.assertIn("not found", res.get_json().get("error", "").lower())

    def test_security_headers_present_on_all_responses(self):
        """Verify security headers (nosniff, XSS protection, Referrer policy) on all responses."""
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(res.headers.get("X-XSS-Protection"), "1; mode=block")
        self.assertEqual(res.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin")

    def test_cors_allows_configured_dev_ports_and_blocks_unknown_origins(self):
        """Verify CORS allows configured Vite ports (5173/5174) and omits header for untrusted origins."""
        for origin in ["http://localhost:5173", "http://localhost:5174"]:
            res = self.client.get("/api/documents", headers={"Origin": origin})
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.headers.get("Access-Control-Allow-Origin"), origin)

        untrusted = self.client.get("/api/documents", headers={"Origin": "https://evil.example.com"})
        self.assertIsNone(untrusted.headers.get("Access-Control-Allow-Origin"))

    # ==========================================
    # 2. UPLOAD VALIDATION & RESTRICTIONS TESTS
    # ==========================================

    def test_upload_rejects_non_pdf_extension(self):
        """Verify uploading non-PDF extensions (.txt, .exe, .sh) is rejected."""
        data = {
            "files": (io.BytesIO(b"malicious script"), "exploit.sh")
        }
        res = self.client.post("/api/upload", data=data, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 400)
        json_data = res.get_json()
        self.assertTrue(any("Only PDF files (.pdf) are allowed" in e.get("error", "") for e in json_data.get("errors", [])))

    def test_upload_rejects_empty_file(self):
        """Verify 0-byte file is rejected."""
        data = {
            "files": (io.BytesIO(b""), "empty.pdf")
        }
        res = self.client.post("/api/upload", data=data, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 400)
        json_data = res.get_json()
        self.assertTrue(any("empty" in e.get("error", "").lower() for e in json_data.get("errors", [])))

    def test_upload_rejects_fake_pdf_missing_magic_header(self):
        """Verify file named .pdf without %PDF- magic signature is rejected."""
        data = {
            "files": (io.BytesIO(b"NOT A REAL PDF CONTENT AT ALL"), "fake.pdf")
        }
        res = self.client.post("/api/upload", data=data, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 400)
        json_data = res.get_json()
        self.assertTrue(any("invalid pdf format" in e.get("error", "").lower() for e in json_data.get("errors", [])))

    def test_upload_no_files_provided(self):
        """Verify empty upload request returns 400."""
        res = self.client.post("/api/upload", data={}, content_type="multipart/form-data")
        self.assertEqual(res.status_code, 400)

    # ==========================================
    # 3. CHAT INPUT VALIDATION TESTS
    # ==========================================

    def test_chat_rejects_empty_question(self):
        """Verify empty question returns 400."""
        res = self.client.post("/api/chat", json={"question": "   "})
        self.assertEqual(res.status_code, 400)
        self.assertIn("Question is required", res.get_json().get("error", ""))

    def test_chat_rejects_oversized_question(self):
        """Verify question exceeding 2,000 characters is rejected."""
        huge_question = "Explain this code " * 200  # > 3000 chars
        res = self.client.post("/api/chat", json={"question": huge_question})
        self.assertEqual(res.status_code, 400)
        self.assertIn("exceeds the maximum length", res.get_json().get("error", ""))

    def test_chat_with_no_documents_returns_helpful_message(self):
        """Verify chat returns friendly prompt when no documents are uploaded."""
        res = self.client.post("/api/chat", json={"question": "What is in app.py?"})
        self.assertEqual(res.status_code, 200)
        json_data = res.get_json()
        self.assertIn("No documents have been uploaded yet", json_data.get("answer", ""))
        self.assertEqual(json_data.get("sources"), [])

    # ==========================================
    # 4. CONVERSATION CRUD & INTEGRITY TESTS
    # ==========================================

    def test_conversation_lifecycle(self):
        """Verify full lifecycle: create, list, get, rename, and delete conversation."""
        # 1. Create
        create_res = self.client.post("/api/conversations", json={"title": "Test Security Conversation"})
        self.assertEqual(create_res.status_code, 201)
        conv = create_res.get_json()
        conv_id = conv["id"]
        self.assertTrue(is_valid_uuid(conv_id))
        self.assertEqual(conv["title"], "Test Security Conversation")

        # 2. List
        list_res = self.client.get("/api/conversations")
        self.assertEqual(list_res.status_code, 200)
        conv_ids = [c["id"] for c in list_res.get_json()["conversations"]]
        self.assertIn(conv_id, conv_ids)

        # 3. Get Single
        get_res = self.client.get(f"/api/conversations/{conv_id}")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.get_json()["title"], "Test Security Conversation")

        # 4. Rename
        rename_res = self.client.put(f"/api/conversations/{conv_id}", json={"title": "Updated Title"})
        self.assertEqual(rename_res.status_code, 200)
        self.assertEqual(rename_res.get_json()["title"], "Updated Title")

        # 5. Delete
        del_res = self.client.delete(f"/api/conversations/{conv_id}")
        self.assertEqual(del_res.status_code, 200)

        # 6. Verify Deleted
        verify_res = self.client.get(f"/api/conversations/{conv_id}")
        self.assertEqual(verify_res.status_code, 404)

    def test_conversation_invalid_id_rejected(self):
        """Verify non-UUID conversation ID returns 400 on GET, PUT, and DELETE."""
        self.assertEqual(self.client.get("/api/conversations/not-a-uuid").status_code, 400)
        self.assertEqual(self.client.put("/api/conversations/not-a-uuid", json={"title": "t"}).status_code, 400)
        self.assertEqual(self.client.delete("/api/conversations/not-a-uuid").status_code, 400)

    def test_conversation_rename_empty_title_rejected(self):
        """Verify renaming conversation with empty or whitespace title returns 400."""
        create_res = self.client.post("/api/conversations", json={"title": "Valid"})
        conv_id = create_res.get_json()["id"]

        res = self.client.put(f"/api/conversations/{conv_id}", json={"title": "   "})
        self.assertEqual(res.status_code, 400)
        self.assertIn("Title cannot be empty", res.get_json().get("error", ""))

    # ==========================================
    # 5. CORE RAG LOGIC & CHUNKING TESTS
    # ==========================================

    def test_chunking_bounds_and_prevent_infinite_loop(self):
        """Verify chunker handles edge-case overlap >= chunk_size without hanging."""
        sample_pages = [{
            "document_id": "test-doc-id",
            "source": "test.pdf",
            "page": 1,
            "text": "Hello world! This is a chunking test for security validation." * 20
        }]
        # Overlap equal to chunk size should be auto-adjusted
        chunks = create_chunks(sample_pages, chunk_size=100, overlap=100)
        self.assertGreater(len(chunks), 0)
        for chunk in chunks:
            self.assertLessEqual(len(chunk["text"]), 100)
            self.assertEqual(chunk["page"], 1)

    def test_bm25_code_tokenization(self):
        """Verify tokenization preserves code paths, filenames, and snake_case."""
        query = "Explain backend/app.py and run_server() function."
        tokens = tokenize_code_and_text(query)
        self.assertIn("backend/app.py", tokens)
        self.assertIn("app.py", tokens)
        self.assertIn("run_server", tokens)
        self.assertIn("function", tokens)

    def test_reranker_prioritizes_exact_filename_match(self):
        """Verify reranker gives significant score priority to exact filename matches."""
        chunks = [
            {
                "document_id": "doc1",
                "source": "FactGuard_AI.pdf",
                "page": 5,
                "text": "General overview of the deep learning architecture."
            },
            {
                "document_id": "doc1",
                "source": "FactGuard_AI.pdf",
                "page": 10,
                "text": "File: backend/app.py\nPurpose: Serves as primary HTTP REST API entry point."
            }
        ]

        # In dense scores, assume both have modest similarity
        dense_scores = {0: 0.65, 1: 0.60}
        bm25 = BM25Index()
        bm25.fit(chunks)
        bm25_scores = bm25.search("explain app.py")

        results = rerank_and_expand(
            query="explain app.py",
            dense_scores=dense_scores,
            bm25_scores=bm25_scores,
            chunks=chunks,
            top_k=1
        )

        self.assertEqual(len(results), 1)
        # Chunk 1 (page 10, which explicitly mentions backend/app.py) must be selected as the top result
        self.assertEqual(results[0]["page"], 10)
        self.assertIn("app.py", results[0]["text"])

    # ==========================================
    # 6. HEALTH & GENERAL SYSTEM TESTS
    # ==========================================

    def test_health_endpoint(self):
        """Verify /api/health returns success, telemetry metrics, and config."""
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data.get("status"), "success")
        self.assertIn("model", data)
        self.assertIn("indexed_documents", data)
        self.assertIn("total_chunks", data)
        self.assertIn("total_questions", data)
        self.assertIn("ollama_connected", data)
        self.assertIn("config", data)
        self.assertIn("top_k", data["config"])

    def test_home_endpoint(self):
        """Verify root / endpoint returns JSON for API clients and HTML SPA for browsers when built."""
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data.get("application"), "DocuMind AI")

        with self.client.get("/", headers={"Accept": "text/html"}) as html_res:
            self.assertEqual(html_res.status_code, 200)
            if os.path.isfile(os.path.join(app_module.FRONTEND_DIST_DIR, "index.html")):
                self.assertIn("DocuMind AI", html_res.get_data(as_text=True))

    def test_unknown_api_route_always_returns_json_404(self):
        """Verify unknown /api/* routes return JSON 404 even with Accept: text/html."""
        res = self.client.get("/api/nonexistent-route", headers={"Accept": "text/html"})
        self.assertEqual(res.status_code, 404)
        data = res.get_json()
        self.assertIn("not found", data.get("error", "").lower())


if __name__ == "__main__":
    unittest.main(verbosity=2)
