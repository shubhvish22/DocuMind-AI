import pymupdf
from config import CHUNK_SIZE, CHUNK_OVERLAP, MAX_PDF_PAGES


def extract_pdf(file_path, document_id, filename, max_pages=MAX_PDF_PAGES):
    """
    Safely extract textual pages from a PDF file with resource limits
    and encryption checks.
    """
    pages = []

    try:
        pdf = pymupdf.open(file_path)
    except Exception as exc:
        raise ValueError(f"Failed to open or parse PDF file: {exc}")

    try:
        if pdf.is_encrypted:
            raise ValueError("Encrypted or password-protected PDFs are not supported.")

        total_pages = len(pdf)
        if total_pages == 0:
            raise ValueError("The PDF document contains no pages.")

        if total_pages > max_pages:
            raise ValueError(
                f"PDF exceeds the maximum allowed length of {max_pages} pages (found {total_pages} pages)."
            )

        for page_number, page in enumerate(pdf, start=1):
            text = page.get_text("text").strip()

            if text:
                pages.append({
                    "document_id": document_id,
                    "source": filename,
                    "page": page_number,
                    "text": text
                })
    finally:
        pdf.close()

    return pages


def create_chunks(pages, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    """
    Splits page text into overlapping chunks, preventing infinite loops
    or invalid stride conditions.
    """
    if overlap >= chunk_size:
        overlap = max(0, chunk_size // 4)

    step = max(1, chunk_size - overlap)
    chunks = []

    for page in pages:
        text = page["text"]
        start = 0

        while start < len(text):
            end = min(start + chunk_size, len(text))
            chunk_text = text[start:end].strip()

            if chunk_text:
                chunks.append({
                    "document_id": page["document_id"],
                    "source": page["source"],
                    "page": page["page"],
                    "text": chunk_text
                })

            if end == len(text):
                break

            start += step

    return chunks
