import re
import math
from collections import Counter


def tokenize_code_and_text(text):
    """
    Tokenizes text while preserving code constructs, dotted filenames
    (e.g., app.py), file paths (backend/app.py), snake_case, and identifiers.
    """
    if not text:
        return []

    # Match paths (with extensions, e.g. backend/app.py), dotted names, identifiers, and words
    raw_tokens = re.findall(
        r"[A-Za-z0-9_\-\.]+(?:/[A-Za-z0-9_\-\.]+)+|\b[A-Za-z0-9_\-]+\.[a-zA-Z0-9_\-]+\b|\b[A-Za-z0-9_]+\b",
        text.lower()
    )
    tokens = []
    for token in raw_tokens:
        tokens.append(token)
        # If token is a path like backend/app.py, also index the basename (app.py)
        if "/" in token:
            basename = token.split("/")[-1]
            if basename:
                tokens.append(basename)

    return [t for t in tokens if len(t) > 1]


class BM25Index:
    """
    Self-contained, high-performance BM25Okapi implementation with code & path awareness.
    """
    def __init__(self, k1=1.5, b=0.75):
        self.k1 = k1
        self.b = b
        self.corpus_size = 0
        self.doc_len = []
        self.avgdl = 0.0
        self.doc_freqs = []
        self.idf = {}

    def fit(self, chunks):
        """Builds BM25 index from a list of chunk dicts (using item['text'])."""
        self.corpus_size = len(chunks)
        if self.corpus_size == 0:
            self.doc_len = []
            self.avgdl = 0.0
            self.doc_freqs = []
            self.idf = {}
            return

        total_tokens = 0
        df = Counter()
        self.doc_len = []
        self.doc_freqs = []

        for chunk in chunks:
            text = chunk.get("text", "")
            tokens = tokenize_code_and_text(text)
            length = len(tokens)
            self.doc_len.append(length)
            total_tokens += length

            freqs = Counter(tokens)
            self.doc_freqs.append(freqs)
            for token in freqs:
                df[token] += 1

        self.avgdl = (total_tokens / self.corpus_size) if self.corpus_size > 0 else 1.0

        # Compute smoothed BM25 IDF
        self.idf = {
            token: math.log(1.0 + (self.corpus_size - count + 0.5) / (count + 0.5))
            for token, count in df.items()
        }

    def search(self, query):
        """
        Returns a dictionary mapping doc_idx -> BM25 score for the given query.
        """
        if self.corpus_size == 0:
            return {}

        query_tokens = tokenize_code_and_text(query)
        scores = {}

        for token in query_tokens:
            if token not in self.idf:
                continue

            idf_val = self.idf[token]
            for doc_idx, freqs in enumerate(self.doc_freqs):
                tf = freqs.get(token, 0)
                if tf > 0:
                    numerator = tf * (self.k1 + 1.0)
                    denominator = tf + self.k1 * (
                        1.0 - self.b + self.b * (self.doc_len[doc_idx] / self.avgdl)
                    )
                    scores[doc_idx] = scores.get(doc_idx, 0.0) + (idf_val * (numerator / denominator))

        return scores
