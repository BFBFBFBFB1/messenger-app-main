from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse

from app.core.deps import get_current_user
from app.models.user import User
from app.services.storage import get_file_path, save_upload

router = APIRouter(tags=["upload"])


@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
):
    """Загрузка файла через REST (не через WebSocket — так в плане)."""
    return await save_upload(file)


@router.get("/files/{filename}")
async def serve_file(filename: str, _: User = Depends(get_current_user)):
    """Отдача загруженного файла (только для авторизованных)."""
    path = get_file_path(filename)
    return FileResponse(path)
