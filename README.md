# Web Messenger (MVP)

Учебный веб-мессенджер: личные и групповые чаты, файлы, presence, read receipts.

## Стек

| Слой | Технология |
|------|------------|
| Frontend | React + TypeScript + Vite + Tailwind |
| Backend | FastAPI + SQLAlchemy 2.0 |
| БД | PostgreSQL |
| Cache/PubSub | Redis |
| Файлы | MinIO (S3-совместимое) |

## Быстрый старт (Docker)

```bash
# из корня репозитория
docker compose up --build
```

Сервисы:
- Frontend: http://localhost:5173
- Backend API: http://localhost:8000
- API docs: http://localhost:8000/docs
- MinIO console: http://localhost:9001 (minioadmin / minioadmin)

## Локальная разработка без Docker

### Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env
# Запустите Postgres и Redis локально или через docker compose up postgres redis minio -d
alembic upgrade head
uvicorn app.main:app --reload
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite проксирует `/api` на `http://localhost:8000`.

## Текущий статус (Фаза 0–5)

- [x] Фазы 0–4: инфра, auth, messaging, presence, файлы, группы
- [x] Rate limiting (login/register, WebSocket)
- [x] Security headers (CSP, X-Frame-Options)
- [x] Расширенный `/health` (БД, GIF API)
- [x] JWT в JSON для мобильных клиентов (`access_token` в login/register)
- [x] Эмодзи-пикер и поиск GIF (Giphy API)
- [x] PWA manifest + mobile meta tags
- [x] `deploy/Caddyfile` + `docker-compose.prod.yml`
- [x] `docs/MOBILE.md` — путь к iOS/Android

## GIF поиск (Giphy)

1. Создайте приложение: https://developers.giphy.com/dashboard/
2. Добавьте в `.env`: `GIPHY_API_KEY=ваш_ключ`
3. Без ключа: эмодзи и загрузка GIF-файлов через 📎 работают

## Деплой на VPS

```bash
# Настройте deploy/Caddyfile (домен) и JWT_SECRET_KEY
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Caddy автоматически получит TLS (Let's Encrypt).

## Тесты

```bash
cd backend
pytest
```

## Структура

```
├── backend/          # FastAPI
├── frontend/         # React SPA
├── docker-compose.yml
└── .env.example
```
