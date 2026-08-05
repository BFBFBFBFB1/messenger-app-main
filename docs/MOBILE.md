# Путь к iOS и Android

Веб-мессенджер уже построен на **REST + WebSocket** — это стандартная архитектура для мобильных клиентов. Один backend обслуживает веб, iOS и Android.

## Рекомендуемый путь (для вашего проекта)

### Вариант 1: React Native + Expo (рекомендуем)

| Плюсы | Минусы |
|-------|--------|
| Один язык (TypeScript) с веб-фронтом | Нужно переписать UI на React Native компоненты |
| Богатая экосистема чатов | Не «веб в обёртке» — нативный UX |
| Expo упрощает сборку iOS/Android | |

**Что переиспользуется из веба:**
- `types/chat.ts`, `types/user.ts` — типы сообщений и API
- Логика `chatStore` (Zustand работает в RN)
- WebSocket протокол (`subscribe`, `send_message`, `typing`, …)
- REST API (`/api/auth/*`, `/api/conversations/*`)

**Что писать заново:**
- UI компоненты (`View`, `Text`, `FlatList` вместо `div`)
- Навигация (`@react-navigation/native`)
- Push-уведомления (Firebase / APNs)

### Вариант 2: Capacitor (веб в нативной обёртке)

| Плюсы | Минусы |
|-------|--------|
| Текущий React-код почти без изменений | Менее «нативный» UX |
| Быстрый выход в App Store / Google Play | WebSocket и файлы нужно тестировать на устройстве |

Подходит, если MVP на вебе уже устраивает и нужен быстрый релиз в сторы.

## API для мобилок

Мобильные клиенты **не используют httpOnly cookies** — только JWT в заголовке или secure storage.

| Endpoint | Назначение |
|----------|------------|
| `POST /api/auth/login` | Получить токены (добавить `access_token` в JSON-ответ для mobile) |
| `GET /api/auth/me` | `Authorization: Bearer <token>` |
| `GET /api/conversations` | Список чатов |
| `GET /api/conversations/:id/messages` | История |
| `WS /ws?token=<jwt>` | Real-time |
| `POST /api/upload` | Файлы |
| `GET /api/gifs/search` | Поиск GIF |

### Следующий шаг для mobile-ready API

Добавить в login/register опциональный ответ с `access_token` в JSON (параллельно с cookies для веба). Это стандартный паттерн для SPA + mobile.

## PWA (промежуточный шаг)

В проекте добавлен `manifest.json` — пользователь может «Добавить на экран» на iOS/Android без App Store. Ограничения: нет push в iOS PWA, слабее offline.

## Эмодзи и GIF

- **Эмодзи** — Unicode в `content`, работает на всех платформах без доп. API.
- **GIF** — `content_type: "gif"` + `file_url` (Giphy URL или загруженный файл). RN: `react-native-fast-image` для GIF.

## Оценка времени (solo)

| Этап | Срок |
|------|------|
| Mobile-ready JWT в API | 1–2 дня |
| React Native MVP (чаты + WS) | 3–4 недели |
| Push notifications | 1–2 недели |
| Capacitor wrap (альтернатива) | 3–5 дней |
