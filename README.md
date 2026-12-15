# 🧠 DocuMind AI — Intelligent PDF Knowledge Workspace

An enterprise-grade, locally hosted Retrieval-Augmented Generation (RAG) assistant designed for conversational search, file-by-file code inspection, and verifiable evidence citation over PDF documents.

Powered by **Ollama (Qwen 2.5:3b)**, **FAISS**, **BM25Okapi**, **Sentence-Transformers**, and **React 19 + Tailwind CSS**.

---

## 🚀 Key Features

- **Hybrid Retrieval Architecture**: Combines dense semantic vector search (FAISS IndexFlatIP) with sparse lexical keyword matching (BM25Okapi) for high precision over text and code identifiers.
- **Filename-Aware Retrieval**: Prioritizes source code files and configuration paths (e.g., `backend/app.py`) when specifically referenced in queries.
- **Directness Reranker & Context Expansion**: Reranks passages based on how directly they answer the user's intent and automatically expands neighboring context chunks (`±2` chunks) so multi-line code walkthroughs are not truncated.
- **Verifiable In-PDF Citations**: Highlights extracted evidence snippets with exact page citations. Clicking any citation jumps directly to that page in the embedded PDF viewer.
- **ChatGPT-Style Markdown Formatter**: Custom-styled message panels with shaded code blocks (`bg-zinc-950`), language badges, one-click copy, and bold subtopic rendering.
- **Interactive PDF Viewer**: Embedded PDF view with **Fit Width** auto-scaling (`view=FitH`), smooth zoom in/out (50% to 250%), and quick page navigation.
- **Multi-Turn Chat History**: Create, switch, rename, and delete multiple conversation threads with persistent storage.
- **Collapsible Sidebar**: Smooth, non-shifting 3-line hamburger hide/show toggle.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS v4, Lucide Icons, Axios |
| **Backend** | Python 3.12+, Flask, Flask-CORS, PyMuPDF (fitz) |
| **Embeddings** | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` |
| **Vector Index** | FAISS (Normalized Inner Product / Cosine Similarity) |
| **Lexical Search**| Custom BM25Okapi with code path tokenization |
| **LLM Inference**| Local Ollama (`qwen2.5:3b`) |

---

## 🔒 Security Architecture

- **Path Traversal Defense**: All document IDs and conversation IDs are strictly validated using UUIDv4 regex. Filesystem access is strictly confined within `UPLOAD_DIR` using path boundary checks.
- **Secure File Ingestion**: Uploads are restricted to valid PDFs with `.pdf` extension validation, `secure_filename` sanitization, and `%PDF-` magic byte signature verification.
- **Content Security Policy (CSP)**: Embedded PDF streaming sets strict `frame-ancestors` restrictions allowing framing only from approved frontend origins.
- **Security Headers**: Automatic middleware injection of `X-Content-Type-Options: nosniff`, `X-XSS-Protection: 1; mode=block`, and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Atomic File Persistence**: Document and conversation metadata registries utilize write-then-rename atomic transactions with thread locking to prevent corruption.

---

## 📂 Project Structure

```
.
├── backend/
│   ├── core/
│   │   ├── bm25.py            # BM25Okapi lexical keyword indexer
│   │   ├── embeddings.py      # SentenceTransformer embeddings generator
│   │   ├── pdf_processor.py   # PDF text extractor & overlapping chunker
│   │   ├── rag_pipeline.py    # Hybrid RAG orchestrator & Ollama caller
│   │   ├── reranker.py        # Directness reranker & context expander
│   │   └── vector_store.py    # FAISS vector store & persistence
│   ├── tests/
│   │   └── test_security_and_api.py # Automated security & unit test suite
│   ├── uploads/               # Uploaded PDFs and chat registries
│   ├── vector_db/             # FAISS index and chunk metadata
│   ├── .env.example           # Environment template
│   ├── app.py                 # Flask REST API entrypoint
│   ├── config.py              # Centralized configuration
│   └── requirements.txt       # Python package dependencies
├── frontend/
│   ├── src/
│   │   ├── components/        # MarkdownRenderer, Sidebar, ErrorBoundary, PDFUploader, DocumentList
│   │   ├── pages/             # Chat.jsx, Dashboard.jsx, Documents.jsx, Settings.jsx
│   │   ├── services/          # api.js client
│   │   ├── App.jsx            # Layout & view router
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
├── .github/
│   └── workflows/
│       └── ci.yml             # GitHub Actions CI (ESLint, Vite build, Python tests)
├── .gitignore                 # Excludes data, uploads, indices & virtual environments
├── LICENSE                    # MIT License
└── README.md
```

---

## ⚡ Getting Started

### Prerequisites

1. **Python 3.10+**
2. **Node.js 18+**
3. **[Ollama](https://ollama.ai/)** installed and running locally with Qwen 2.5:
   ```bash
   ollama pull qwen2.5:3b
   ollama serve
   ```

---

### Backend Setup

1. Open a terminal in the root directory and navigate to `backend`:
   ```bash
   cd backend
   ```

2. Create and activate a virtual environment:
   ```bash
   # Windows
   python -m venv .venv
   .venv\Scripts\activate

   # Linux / macOS
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure environment (optional, defaults provided):
   ```bash
   cp .env.example .env
   ```

5. Start the Flask server:
   ```bash
   python app.py
   ```
   *The backend will be available at `http://127.0.0.1:5000`.*

---

### Frontend Setup

1. Open a second terminal and navigate to `frontend`:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   *Open `http://localhost:5173` in your browser.*

---

### Production Mode (Single-Server Deployment)

1. Build the production React bundle:
   ```bash
   npm --prefix frontend run build
   ```
2. Start the backend server:
   ```bash
   python backend/app.py
   ```
   Flask automatically serves the compiled `frontend/dist` app alongside `/api/*` at `http://127.0.0.1:5000` (using Waitress WSGI when installed and `FLASK_DEBUG=false`).

---

## 🧪 Running Automated Tests

Run the backend security & API test suite (23 tests) and frontend checks:

```bash
# Backend security & API suite (from project root):
python -m unittest -v backend/tests/test_security_and_api.py

# Frontend ESLint & production build:
npm --prefix frontend run lint
npm --prefix frontend run build
```

All checks also run automatically via GitHub Actions in `.github/workflows/ci.yml`.

### Verified Test Cases:
- **Path Traversal Protection**: Rejection of `../` traversal patterns and non-UUID document paths.
- **Upload Security**: Rejection of non-PDFs, empty files, and forged files lacking `%PDF-` signature.
- **Input Sanitization**: Rejection of empty or oversized queries (> 2,000 characters).
- **Security Headers & CORS**: Validation of `nosniff`, `X-XSS-Protection`, `Referrer-Policy`, and dev origin policies.
- **Health & SPA Serving**: Live `/api/health` telemetry, production HTML serving, and strict JSON 404 responses on `/api/*`.
- **Conversation CRUD**: Multi-turn history creation, listing, updating, and atomic deletion.
- **Hybrid Retrieval**: Filename priority matching (`app.py`), BM25 path tokenization, and context expansion.

---

## 📜 License

Released under the [MIT License](LICENSE). Free for educational and commercial use.
