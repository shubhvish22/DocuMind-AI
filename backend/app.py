import os
import json
import uuid
import re
import datetime
import logging
import threading

from flask import Flask, request, jsonify, send_file, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
import httpx

from config import (
    UPLOAD_DIR,
    FRONTEND_DIST_DIR,
    MAX_CONTENT_LENGTH,
    MAX_FILE_SIZE,
    MAX_PDF_PAGES,
    CHUNK_SIZE,
    CHUNK_OVERLAP,
    TOP_K,
    ALLOWED_ORIGINS,
    HOST,
    PORT,
    DEBUG,
    OLLAMA_MODEL,
    OLLAMA_HOST,
    EMBEDDING_MODEL
)
from core.pdf_processor import extract_pdf, create_chunks
from core.rag_pipeline import RAGPipeline

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("documind-api")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH

# Enable CORS for configured frontend origins
CORS(
    app,
    resources={
        r"/api/*": {
            "origins": ALLOWED_ORIGINS,
            "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
            "allow_headers": ["Content-Type", "Authorization"]
        }
    }
)

os.makedirs(UPLOAD_DIR, exist_ok=True)
REGISTRY_PATH = os.path.join(UPLOAD_DIR, "documents.json")
registry_lock = threading.Lock()

CONVERSATIONS_PATH = os.path.join(UPLOAD_DIR, "conversations.json")
conversations_lock = threading.Lock()

# UUID v4 validation pattern
UUID_REGEX = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE
)


def is_valid_uuid(val):
    return bool(val and isinstance(val, str) and UUID_REGEX.match(val))


def get_safe_pdf_path(document_id):
    """
    Validates document_id and returns the absolute file path,
    ensuring it does not traverse outside UPLOAD_DIR.
    """
    if not is_valid_uuid(document_id):
        return None

    upload_dir_abs = os.path.abspath(UPLOAD_DIR)
    file_path = os.path.abspath(os.path.join(upload_dir_abs, f"{document_id}.pdf"))

    # Path traversal protection
    if not file_path.startswith(upload_dir_abs + os.sep):
        return None

    return file_path


def load_documents():
    """Safely loads document registry with fallback on corrupted data."""
    if os.path.exists(REGISTRY_PATH):
        try:
            with open(REGISTRY_PATH, "r", encoding="utf-8") as file:
                return json.load(file)
        except Exception as exc:
            logger.error(f"Error loading registry JSON: {exc}. Initializing empty registry.")
            return {}
    return {}


def save_documents(docs):
    """Atomically saves document registry using write-then-rename pattern."""
    with registry_lock:
        temp_path = f"{REGISTRY_PATH}.tmp"
        with open(temp_path, "w", encoding="utf-8") as file:
            json.dump(docs, file, indent=2, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temp_path, REGISTRY_PATH)


def load_conversations():
    """Safely loads chat conversations with fallback on corrupted data."""
    if os.path.exists(CONVERSATIONS_PATH):
        try:
            with open(CONVERSATIONS_PATH, "r", encoding="utf-8") as file:
                return json.load(file)
        except Exception as exc:
            logger.error(f"Error loading conversations JSON: {exc}. Initializing empty conversations.")
            return {}
    return {}


def save_conversations(convs):
    """Atomically saves conversations using write-then-rename pattern."""
    with conversations_lock:
        temp_path = f"{CONVERSATIONS_PATH}.tmp"
        with open(temp_path, "w", encoding="utf-8") as file:
            json.dump(convs, file, indent=2, ensure_ascii=False)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temp_path, CONVERSATIONS_PATH)


documents = load_documents()
conversations = load_conversations()
pipeline = RAGPipeline()


# Security headers middleware
@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


def check_ollama_status():
    """Checks live Ollama connectivity and whether the configured model is available."""
    if app.config.get("TESTING"):
        return {"connected": False, "model_ready": False}

    try:
        tags_url = f"{OLLAMA_HOST.rstrip('/')}/api/tags"
        with httpx.Client(timeout=1.2, trust_env=False) as client:
            resp = client.get(tags_url)
        if resp.status_code != 200:
            return {"connected": False, "model_ready": False}

        models = resp.json().get("models", [])
        model_names = [m.get("name", "") for m in models]
        target = OLLAMA_MODEL.lower()
        target_base = target.split(":")[0]
        model_ready = any(
            name.lower() == target or name.lower().split(":")[0] == target_base
            for name in model_names
        )
        return {"connected": True, "model_ready": model_ready}
    except Exception:
        return {"connected": False, "model_ready": False}


# Home route (serves production React build for browser requests, JSON for API probes)
@app.route("/", methods=["GET"])
def home():
    index_path = os.path.join(FRONTEND_DIST_DIR, "index.html")
    accepts_html = "text/html" in (request.headers.get("Accept") or "")
    if accepts_html and os.path.isfile(index_path):
        return send_from_directory(FRONTEND_DIST_DIR, "index.html")

    return jsonify({
        "application": "DocuMind AI",
        "status": "running",
        "message": "Welcome to DocuMind AI API",
        "health": "/api/health"
    })


# Serve built frontend static assets when running in production mode
@app.route("/assets/<path:filename>", methods=["GET"])
def serve_frontend_assets(filename):
    assets_dir = os.path.join(FRONTEND_DIST_DIR, "assets")
    if not os.path.isdir(assets_dir):
        return jsonify({"error": "The requested resource was not found."}), 404
    return send_from_directory(assets_dir, filename)


@app.route("/favicon.svg", methods=["GET"])
def serve_public_favicon():
    file_path = os.path.join(FRONTEND_DIST_DIR, "favicon.svg")
    if os.path.isfile(file_path):
        return send_from_directory(FRONTEND_DIST_DIR, "favicon.svg")
    return jsonify({"error": "The requested resource was not found."}), 404


# Health check & live system diagnostics
@app.route("/api/health", methods=["GET"])
def health():
    with registry_lock:
        doc_values = list(documents.values())
    with conversations_lock:
        conv_values = list(conversations.values())

    total_chunks = sum(d.get("chunks", 0) for d in doc_values)
    total_pages = sum(d.get("pages", 0) for d in doc_values)
    total_questions = sum(
        1
        for conv in conv_values
        for msg in conv.get("messages", [])
        if msg.get("role") == "user"
    )
    ollama_status = check_ollama_status()

    return jsonify({
        "status": "success",
        "message": "DocuMind AI backend is running",
        "model": OLLAMA_MODEL,
        "embedding_model": EMBEDDING_MODEL,
        "indexed_documents": len(doc_values),
        "total_chunks": total_chunks,
        "total_pages": total_pages,
        "total_conversations": len(conv_values),
        "total_questions": total_questions,
        "ollama_connected": ollama_status["connected"],
        "ollama_model_ready": ollama_status["model_ready"],
        "config": {
            "chunk_size": CHUNK_SIZE,
            "chunk_overlap": CHUNK_OVERLAP,
            "top_k": TOP_K,
            "max_file_size_mb": MAX_FILE_SIZE // (1024 * 1024),
            "max_pdf_pages": MAX_PDF_PAGES
        }
    })


# Upload PDFs
@app.route("/api/upload", methods=["POST"])
def upload_pdfs():
    files = request.files.getlist("files")

    if not files or all(not f.filename for f in files):
        return jsonify({
            "error": "Please select at least one valid PDF file."
        }), 400

    uploaded = []
    errors = []

    for file in files:
        if not file.filename:
            continue

        raw_filename = file.filename
        safe_name = secure_filename(raw_filename)

        if not safe_name or not safe_name.lower().endswith(".pdf"):
            errors.append({
                "filename": raw_filename,
                "error": "Only PDF files (.pdf) are allowed."
            })
            continue

        document_id = str(uuid.uuid4())
        file_path = get_safe_pdf_path(document_id)

        if not file_path:
            errors.append({
                "filename": safe_name,
                "error": "Failed to generate a secure storage path."
            })
            continue

        try:
            # Stream / read file content safely
            file_bytes = file.read()

            if len(file_bytes) == 0:
                raise ValueError("Uploaded file is empty (0 bytes).")

            if len(file_bytes) > MAX_FILE_SIZE:
                raise ValueError(
                    f"File exceeds maximum allowed size of {MAX_FILE_SIZE // (1024 * 1024)} MB."
                )

            # Validate PDF magic header bytes
            if not file_bytes.startswith(b"%PDF-"):
                raise ValueError("Invalid PDF format: missing PDF signature.")

            with open(file_path, "wb") as output:
                output.write(file_bytes)

            # Safely extract text pages
            pages = extract_pdf(
                file_path=file_path,
                document_id=document_id,
                filename=safe_name
            )

            # Create text chunks
            chunks = create_chunks(
                pages=pages,
                chunk_size=CHUNK_SIZE,
                overlap=CHUNK_OVERLAP
            )

            if not chunks:
                raise ValueError(
                    "No extractable text found in PDF. Scanned documents require OCR."
                )

            # Index chunks in vector store
            pipeline.add_documents(chunks)

            # Update document registry
            doc_entry = {
                "id": document_id,
                "filename": safe_name,
                "pages": len(pages),
                "chunks": len(chunks)
            }

            with registry_lock:
                documents[document_id] = doc_entry

            uploaded.append(doc_entry)

        except Exception as error:
            if isinstance(error, ValueError):
                logger.warning(f"Validation failed processing upload for '{safe_name}': {error}")
                public_error = str(error)
            else:
                logger.exception(f"Unexpected error processing upload for '{safe_name}'")
                public_error = "Failed to process PDF document due to an internal error."

            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                except OSError as os_err:
                    logger.error(f"Failed removing temporary file {file_path}: {os_err}")

            errors.append({
                "filename": safe_name,
                "error": public_error
            })

    save_documents(documents)

    status_code = 200 if uploaded else 400
    return jsonify({
        "message": "PDF processing completed.",
        "uploaded": uploaded,
        "errors": errors
    }), status_code


# Get all documents
@app.route("/api/documents", methods=["GET"])
def get_documents():
    with registry_lock:
        doc_list = list(documents.values())

    return jsonify({
        "documents": doc_list,
        "total": len(doc_list)
    })


# View or open uploaded PDF
@app.route("/api/documents/<document_id>/pdf", methods=["GET"])
def view_pdf(document_id):
    if not is_valid_uuid(document_id):
        return jsonify({"error": "Invalid document ID format."}), 400

    with registry_lock:
        doc_info = documents.get(document_id)

    if not doc_info:
        return jsonify({"error": "Document not found in registry."}), 404

    file_path = get_safe_pdf_path(document_id)
    if not file_path or not os.path.isfile(file_path):
        return jsonify({"error": "PDF file not found on the server."}), 404

    # Allow framing from configured frontend origins for embedded PDF preview
    response = send_file(
        file_path,
        mimetype="application/pdf",
        as_attachment=False,
        download_name=doc_info["filename"],
        conditional=True
    )

    frame_ancestors = " ".join(ALLOWED_ORIGINS)
    response.headers["Content-Security-Policy"] = (
        f"frame-ancestors 'self' {frame_ancestors};"
    )
    response.headers["Cache-Control"] = "private, max-age=3600"
    return response


# List all conversations
@app.route("/api/conversations", methods=["GET"])
def get_conversations():
    with conversations_lock:
        conv_list = [
            {
                "id": c["id"],
                "title": c.get("title", "New Conversation"),
                "created_at": c.get("created_at"),
                "updated_at": c.get("updated_at"),
                "message_count": len(c.get("messages", []))
            }
            for c in conversations.values()
        ]

    conv_list.sort(key=lambda x: x.get("updated_at") or "", reverse=True)
    return jsonify({
        "conversations": conv_list,
        "total": len(conv_list)
    })


# Create new conversation
@app.route("/api/conversations", methods=["POST"])
def create_conversation():
    data = request.get_json(silent=True) or {}
    raw_title = data.get("title", "").strip()[:100]
    title = raw_title if raw_title else "New Conversation"
    conv_id = str(uuid.uuid4())
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()

    new_conv = {
        "id": conv_id,
        "title": title,
        "created_at": now,
        "updated_at": now,
        "messages": []
    }

    with conversations_lock:
        conversations[conv_id] = new_conv

    save_conversations(conversations)
    return jsonify(new_conv), 201


# Get single conversation with full message history
@app.route("/api/conversations/<conversation_id>", methods=["GET"])
def get_conversation(conversation_id):
    if not is_valid_uuid(conversation_id):
        return jsonify({"error": "Invalid conversation ID format."}), 400

    with conversations_lock:
        conv = conversations.get(conversation_id)

    if not conv:
        return jsonify({"error": "Conversation not found."}), 404

    return jsonify(conv)


# Rename / update conversation
@app.route("/api/conversations/<conversation_id>", methods=["PUT"])
def update_conversation(conversation_id):
    if not is_valid_uuid(conversation_id):
        return jsonify({"error": "Invalid conversation ID format."}), 400

    data = request.get_json(silent=True) or {}
    title = data.get("title", "").strip()[:100]

    if not title:
        return jsonify({"error": "Title cannot be empty."}), 400

    with conversations_lock:
        if conversation_id not in conversations:
            return jsonify({"error": "Conversation not found."}), 404

        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        conversations[conversation_id]["title"] = title
        conversations[conversation_id]["updated_at"] = now
        updated = conversations[conversation_id].copy()

    save_conversations(conversations)
    return jsonify(updated)


# Delete conversation
@app.route("/api/conversations/<conversation_id>", methods=["DELETE"])
def delete_conversation(conversation_id):
    if not is_valid_uuid(conversation_id):
        return jsonify({"error": "Invalid conversation ID format."}), 400

    with conversations_lock:
        if conversation_id not in conversations:
            return jsonify({"error": "Conversation not found."}), 404

        del conversations[conversation_id]

    save_conversations(conversations)
    return jsonify({"message": "Conversation deleted successfully."})


# Chat with documents
@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True) or {}
    question = data.get("question", "")
    conversation_id = data.get("conversation_id")

    if not isinstance(question, str) or not question.strip():
        return jsonify({
            "error": "Question is required and must be a non-empty string."
        }), 400

    trimmed_question = question.strip()
    if len(trimmed_question) > 2000:
        return jsonify({
            "error": "Question exceeds the maximum length of 2,000 characters."
        }), 400

    if not documents:
        return jsonify({
            "answer": "No documents have been uploaded yet. Please upload a PDF to begin chatting.",
            "sources": []
        })

    # Ensure conversation exists or initialize one
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with conversations_lock:
        if conversation_id and is_valid_uuid(conversation_id) and conversation_id in conversations:
            conv = conversations[conversation_id]
        else:
            conversation_id = str(uuid.uuid4())
            auto_title = trimmed_question[:36].strip()
            if len(trimmed_question) > 36:
                auto_title += "..."
            conv = {
                "id": conversation_id,
                "title": auto_title or "New Conversation",
                "created_at": now,
                "updated_at": now,
                "messages": []
            }
            conversations[conversation_id] = conv

    try:
        # Resolve multi-turn contextual query for follow-ups (e.g. "its their in page no. 10")
        search_query = trimmed_question
        with conversations_lock:
            prev_msgs = conv.get("messages", [])
            user_prev = [m for m in prev_msgs if m.get("role") == "user"]
            if user_prev:
                last_q = user_prev[-1].get("text", "")
                lower_q = trimmed_question.lower()
                if len(trimmed_question.split()) <= 8 or any(w in lower_q for w in ["it", "its", "page", "pg", "that", "this", "there", "their"]):
                    search_query = f"{last_q} {trimmed_question}"

        result = pipeline.ask(trimmed_question, search_query=search_query)

        # Record messages in persistent conversation history
        user_msg = {
            "id": str(uuid.uuid4()),
            "role": "user",
            "text": trimmed_question,
            "created_at": now
        }

        assistant_now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        assistant_msg = {
            "id": str(uuid.uuid4()),
            "role": "assistant",
            "text": result["answer"],
            "sources": result["sources"],
            "created_at": assistant_now
        }

        with conversations_lock:
            if conversation_id in conversations:
                conversations[conversation_id]["messages"].extend([user_msg, assistant_msg])
                conversations[conversation_id]["updated_at"] = assistant_now

        save_conversations(conversations)

        return jsonify({
            "answer": result["answer"],
            "sources": result["sources"],
            "conversation_id": conversation_id,
            "conversation_title": conv["title"]
        })

    except ConnectionError as conn_err:
        logger.error(f"Chat connection failure: {conn_err}")
        return jsonify({
            "error": "Unable to connect to Ollama. Please ensure Ollama is installed and running."
        }), 503

    except Exception as error:
        logger.exception("Chat request failed unexpectedly")
        return jsonify({
            "error": "An unexpected error occurred while processing your question."
        }), 500


# Summarize documents
@app.route("/api/summarize", methods=["POST"])
def summarize():
    data = request.get_json(silent=True) or {}
    document_id = data.get("document_id")

    if document_id:
        if not is_valid_uuid(document_id):
            return jsonify({"error": "Invalid document ID format."}), 400

        with registry_lock:
            if document_id not in documents:
                return jsonify({"error": "Document not found."}), 404

    try:
        summary = pipeline.summarize(document_id)
        return jsonify({
            "summary": summary
        })

    except ConnectionError as conn_err:
        logger.error(f"Summarize connection failure: {conn_err}")
        return jsonify({
            "error": "Unable to connect to Ollama. Please ensure Ollama is installed and running."
        }), 503

    except Exception as error:
        logger.exception("Summary request failed unexpectedly")
        return jsonify({
            "error": "An unexpected error occurred while generating the summary."
        }), 500


# Delete document
@app.route("/api/documents/<document_id>", methods=["DELETE"])
def delete_document(document_id):
    if not is_valid_uuid(document_id):
        return jsonify({"error": "Invalid document ID format."}), 400

    with registry_lock:
        if document_id not in documents:
            return jsonify({"error": "Document not found."}), 404

    file_path = get_safe_pdf_path(document_id)

    try:
        # Remove vectors from FAISS index and chunk store
        pipeline.store.delete_document(document_id)

        # Remove PDF file
        if file_path and os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError as os_err:
                logger.warning(f"Could not remove PDF file {file_path}: {os_err}")

        # Update registry
        with registry_lock:
            if document_id in documents:
                del documents[document_id]

        save_documents(documents)

        return jsonify({
            "message": "Document deleted successfully."
        })

    except Exception as error:
        logger.exception("Document deletion failed")
        return jsonify({
            "error": "An unexpected error occurred while deleting the document."
        }), 500


# File size limit handler
@app.errorhandler(413)
def file_too_large(error):
    max_mb = MAX_CONTENT_LENGTH // (1024 * 1024)
    return jsonify({
        "error": f"Upload size exceeds the {max_mb} MB limit."
    }), 413


# Generic 404 handler (keeps /api/* strictly JSON, allows SPA fallback for browser navigation)
@app.errorhandler(404)
def not_found(error):
    if not request.path.startswith("/api/"):
        index_path = os.path.join(FRONTEND_DIST_DIR, "index.html")
        accepts_html = "text/html" in (request.headers.get("Accept") or "")
        if accepts_html and os.path.isfile(index_path):
            return send_from_directory(FRONTEND_DIST_DIR, "index.html")

    return jsonify({
        "error": "The requested resource was not found."
    }), 404


if __name__ == "__main__":
    logger.info(
        f"Starting DocuMind AI on {HOST}:{PORT} (debug={DEBUG})"
    )
    if not DEBUG:
        try:
            from waitress import serve
            logger.info("Serving with Waitress production WSGI server (8 threads)")
            serve(app, host=HOST, port=PORT, threads=8)
        except ImportError:
            app.run(
                host=HOST,
                port=PORT,
                debug=False,
                threaded=True
            )
    else:
        app.run(
            host=HOST,
            port=PORT,
            debug=DEBUG,
            threaded=True
        )
