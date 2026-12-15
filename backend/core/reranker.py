import re


def extract_target_filenames(query):
    """
    Extracts potential source code and configuration filenames from the query,
    supporting path prefixes (e.g. 'backend/app.py' -> {'backend/app.py', 'app.py'}).
    """
    matches = set(
        re.findall(
            r"\b(?:[a-zA-Z0-9_\-]+/)*[a-zA-Z0-9_\-]+\.[a-zA-Z0-9_]+\b",
            query.lower()
        )
    )
    # Filter out common web domains
    filtered = {
        m for m in matches
        if not m.endswith((".com", ".org", ".net", ".io", ".edu", ".gov"))
    }

    # Also add the basename if path is present (e.g. backend/app.py -> app.py)
    all_targets = set(filtered)
    for m in filtered:
        if "/" in m:
            all_targets.add(m.split("/")[-1])

    return all_targets


def extract_target_page(query):
    """Extracts explicit page number references (e.g. 'page 10', 'page no. 10', 'p. 10')."""
    match = re.search(
        r"\b(?:page|pg|p\.?)\s*(?:no\.?|number)?\s*(\d+)\b",
        query,
        re.IGNORECASE
    )
    return int(match.group(1)) if match else None


def rerank_and_expand(
    query,
    dense_scores,
    bm25_scores,
    chunks,
    top_k=8,
    expand_window=2
):
    """
    1. Filename-aware retrieval priority (e.g., backend/app.py, app.py).
    2. Hybrid score combination (FAISS dense + BM25 sparse).
    3. Directness reranking based on how directly chunks answer the question.
    4. Context expansion: retrieves neighboring chunks so code explanations are complete.
    """
    if not chunks:
        return []

    target_files = extract_target_filenames(query)
    target_page = extract_target_page(query)

    query_lower = query.lower()
    is_explanatory = any(
        term in query_lower
        for term in ["explain", "walkthrough", "code", "what is", "how does", "describe", "detail"]
    )

    # Normalize BM25 scores
    max_bm25 = max(bm25_scores.values()) if bm25_scores else 1.0
    if max_bm25 <= 0:
        max_bm25 = 1.0

    # Combine all candidate indices
    all_candidates = set(dense_scores.keys()) | set(
        sorted(bm25_scores.keys(), key=lambda i: bm25_scores[i], reverse=True)[:35]
    )

    scored_candidates = []
    for idx in all_candidates:
        if not (0 <= idx < len(chunks)):
            continue

        chunk = chunks[idx]
        text_lower = chunk.get("text", "").lower()

        dense_score = dense_scores.get(idx, 0.0)
        bm25_score = bm25_scores.get(idx, 0.0) / max_bm25

        directness_boost = 0.0

        # Requirement 1: Filename-aware retrieval priority
        if target_files:
            for tf in target_files:
                basename = tf.split("/")[-1]
                # Strong priority if this chunk defines the file: e.g. "File: backend/app.py"
                if (
                    f"file: {tf}" in text_lower
                    or f"file: backend/{basename}" in text_lower
                    or f"file: {basename}" in text_lower
                    or f"file:{tf}" in text_lower
                ):
                    directness_boost += 1.8  # Top priority
                elif tf in text_lower or basename in text_lower:
                    directness_boost += 0.45

        # Page intent priority
        if target_page is not None and chunk.get("page") == target_page:
            directness_boost += 1.2

        # Requirement 3: Reranking based on directness of answer
        if is_explanatory:
            # Boost chunks containing actual structural explanations and code walkthroughs
            if any(
                marker in text_lower
                for marker in [
                    "• purpose:",
                    "code walkthrough",
                    "why it exists:",
                    "lines ",
                    "functions and methods",
                    "dependencies:"
                ]
            ):
                directness_boost += 0.40

        # Weighted hybrid + directness rerank score
        total_score = (0.45 * dense_score) + (0.35 * bm25_score) + directness_boost
        scored_candidates.append((idx, total_score, dense_score, bm25_score))

    # Sort candidates by rerank score
    scored_candidates.sort(key=lambda item: item[1], reverse=True)
    top_candidates = scored_candidates[:top_k]

    # Requirement 4: Context expansion across neighboring chunks
    expanded_indices = set()
    for idx, rscore, _, _ in top_candidates:
        expanded_indices.add(idx)
        center_chunk = chunks[idx]
        doc_id = center_chunk.get("document_id")
        page_num = center_chunk.get("page")

        # Pull neighboring chunks within expand_window on the same document and page/section
        for offset in range(-expand_window, expand_window + 1):
            neighbor_idx = idx + offset
            if 0 <= neighbor_idx < len(chunks):
                neighbor = chunks[neighbor_idx]
                if neighbor.get("document_id") == doc_id and neighbor.get("page") == page_num:
                    expanded_indices.add(neighbor_idx)

    # Sort final chunks chronologically for logical narrative reading order
    ordered_indices = sorted(
        expanded_indices,
        key=lambda i: (chunks[i].get("source", ""), chunks[i].get("page", 0), i)
    )

    results = []
    score_lookup = {idx: sc for idx, sc, _, _ in top_candidates}
    for idx in ordered_indices:
        item = chunks[idx].copy()
        # Preserve reranker score for top chunks, default baseline for expanded context
        item["score"] = score_lookup.get(idx, 0.50)
        results.append(item)

    return results
