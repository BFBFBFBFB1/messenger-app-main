"""Локальное хранение файлов (dev). В production — MinIO/S3."""

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config import settings

# Папка uploads рядом с backend/
UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_FILE_SIZE = 25 * 1024 * 1024  # 25 MB
MAX_AVATAR_SIZE = 5 * 1024 * 1024  # 5 MB

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
ALLOWED_FILE_TYPES = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
}
ALLOWED_TYPES = ALLOWED_IMAGE_TYPES | ALLOWED_FILE_TYPES


def _content_type_for_mime(mime: str) -> str:
    if mime == "image/gif":
        return "gif"
    if mime in ALLOWED_IMAGE_TYPES:
        return "image"
    return "file"


async def save_upload(file: UploadFile) -> dict:
    """Сохраняет файл на диск и возвращает метаданные для сообщения."""
    if not file.content_type or file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неподдерживаемый тип файла. Разрешены: jpg, png, webp, gif, pdf, doc, docx, txt",
        )

    data = await file.read()
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Файл слишком большой (макс. {MAX_FILE_SIZE // 1024 // 1024} MB)",
        )

    ext = Path(file.filename or "file").suffix.lower()
    if not ext:
        ext_map = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif",
            "application/pdf": ".pdf",
            "text/plain": ".txt",
        }
        ext = ext_map.get(file.content_type, ".bin")

    key = f"{uuid.uuid4()}{ext}"
    path = UPLOAD_DIR / key
    path.write_bytes(data)

    # URL, по которому клиент получит файл
    url = f"/api/files/{key}"
    content_type = _content_type_for_mime(file.content_type)

    return {
        "url": url,
        "mime": file.content_type,
        "size": len(data),
        "content_type": content_type,
        "filename": file.filename or key,
    }


async def save_avatar(file: UploadFile) -> str:
    """Сохраняет аватар (только изображения) и возвращает URL."""
    if not file.content_type or file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Аватар: разрешены jpg, png, webp, gif",
        )

    data = await file.read()
    if len(data) > MAX_AVATAR_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Аватар слишком большой (макс. {MAX_AVATAR_SIZE // 1024 // 1024} MB)",
        )

    ext = Path(file.filename or "avatar").suffix.lower()
    if not ext:
        ext_map = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif",
        }
        ext = ext_map.get(file.content_type, ".jpg")

    key = f"avatar_{uuid.uuid4()}{ext}"
    path = UPLOAD_DIR / key
    path.write_bytes(data)

    return f"/api/files/{key}"


def get_file_path(key: str) -> Path:
    """Безопасный путь к файлу (защита от path traversal)."""
    safe_key = Path(key).name
    path = UPLOAD_DIR / safe_key
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return path
