import os
import json
import logging
import threading
import faiss
import numpy as np

from config import VECTOR_DIR, TOP_K
from core.embeddings import generate_embeddings
from core.bm25 import BM25Index
from core.reranker import rerank_and_expand

logger = logging.getLogger(__name__)

INDEX_PATH = os.path.join(VECTOR_DIR, "index.faiss")
CHUNKS_PATH = os.path.join(VECTOR_DIR, "chunks.json")


class VectorStore:

    def __init__(self):
        self.lock = threading.Lock()
        self.index = None
        self.chunks = []
        self.bm25 = BM25Index()

        self.load()

    def _rebuild_index_unlocked(self):
        """Rebuilds the FAISS index and BM25 index from in-memory chunks. Must be called with lock held."""
        if not self.chunks:
            self.index = None
            self.bm25 = BM25Index()
            return

        texts = [item["text"] for item in self.chunks]
        vectors = generate_embeddings(texts)

        dimension = vectors.shape[1]
        self.index = faiss.IndexFlatIP(dimension)
        self.index.add(np.ascontiguousarray(vectors))

        # Rebuild BM25 sparse index
        self.bm25.fit(self.chunks)

    def add_documents(self, chunks):
        if not chunks:
            return

        texts = [item["text"] for item in chunks]
        vectors = generate_embeddings(texts)

        with self.lock:
            if self.index is None:
                dimension = vectors.shape[1]
                self.index = faiss.IndexFlatIP(dimension)

            self.index.add(np.ascontiguousarray(vectors))
            self.chunks.extend(chunks)

            # Update BM25 with updated corpus
            self.bm25.fit(self.chunks)

            self._save_unlocked()

    def search(self, question, top_k=TOP_K):
        """
        Hybrid Retrieval Architecture:
        1. Filename-aware retrieval (exact matches like backend/app.py prioritized)
        2. Hybrid search (FAISS dense semantic + BM25 sparse lexical)
        3. Reranking (reorders chunks based on how directly they answer the question)
        4. Context expansion (retrieves neighboring chunks to avoid cutting code explanations)
        """
        with self.lock:
            if self.index is None or not self.chunks:
                return []

            candidate_k = min(len(self.chunks), max(top_k * 4, 35))

            # 1. FAISS dense semantic search
            query_vector = generate_embeddings([question])
            raw_scores, raw_indices = self.index.search(query_vector, candidate_k)

            dense_scores = {}
            for score, idx in zip(raw_scores[0], raw_indices[0]):
                if 0 <= idx < len(self.chunks):
                    dense_scores[idx] = float(score)

            # 2. BM25 sparse lexical search
            bm25_scores = self.bm25.search(question)

            # 3 & 4. Filename priority + Hybrid Reranking + Context Expansion
            results = rerank_and_expand(
                query=question,
                dense_scores=dense_scores,
                bm25_scores=bm25_scores,
                chunks=self.chunks,
                top_k=top_k,
                expand_window=2
            )

            return results

    def delete_document(self, document_id):
        with self.lock:
            initial_count = len(self.chunks)
            self.chunks = [
                chunk for chunk in self.chunks
                if chunk["document_id"] != document_id
            ]

            if len(self.chunks) == initial_count:
                return  # No change

            self._rebuild_index_unlocked()
            self._save_unlocked()

    def _save_unlocked(self):
        """Atomically saves FAISS index and chunks metadata. Must be called with lock held."""
        os.makedirs(VECTOR_DIR, exist_ok=True)

        # Save FAISS index
        if self.index is not None:
            faiss.write_index(self.index, INDEX_PATH)
        elif os.path.exists(INDEX_PATH):
            try:
                os.remove(INDEX_PATH)
            except OSError as err:
                logger.warning(f"Failed to remove stale index file: {err}")

        # Atomically save chunks JSON
        temp_chunks_path = f"{CHUNKS_PATH}.tmp"
        with open(temp_chunks_path, "w", encoding="utf-8") as file:
            json.dump(self.chunks, file, ensure_ascii=False, indent=2)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temp_chunks_path, CHUNKS_PATH)

    def save(self):
        with self.lock:
            self._save_unlocked()

    def load(self):
        with self.lock:
            self.chunks = []
            self.index = None
            self.bm25 = BM25Index()

            if os.path.exists(CHUNKS_PATH):
                try:
                    with open(CHUNKS_PATH, "r", encoding="utf-8") as file:
                        self.chunks = json.load(file)
                except Exception as exc:
                    logger.error(f"Failed to load chunks metadata: {exc}")
                    self.chunks = []

            if os.path.exists(INDEX_PATH):
                try:
                    self.index = faiss.read_index(INDEX_PATH)
                except Exception as exc:
                    logger.warning(f"Failed to read FAISS index from disk: {exc}")
                    self.index = None

            # Self-healing: if index and chunks are mismatched or index is missing, rebuild
            if self.chunks:
                if self.index is None or self.index.ntotal != len(self.chunks):
                    logger.warning(
                        "FAISS index missing or out of sync with chunks metadata. Auto-rebuilding..."
                    )
                    self._rebuild_index_unlocked()
                    self._save_unlocked()
                else:
                    # Build BM25 index over loaded chunks
                    self.bm25.fit(self.chunks)
            else:
                self.index = None
                self.bm25 = BM25Index()
