# Развёртывание отдельного сайта

Репозиторий: `fitous52-a11y/manikur-yandex`. Старый сайт `manikur-zapis` и его API не меняются.

## Уже создано и настроено

- YDB Serverless: `manikur-booking-db`; таблицы созданы, миграция применена, добавлены настройки мастера и четыре услуги.
- Cloud Function: `manikur-booking-api`; используется сервисный аккаунт с доступом к YDB.
- API Gateway: `https://d5dj2grrp1vt9orl32ec.fovt0b64.apigw.yandexcloud.net`.
- GitHub Pages: `https://fitous52-a11y.github.io/manikur-yandex/`.
- GitHub Actions variable `VITE_API_BASE_URL` настроена; последняя сборка Pages завершилась успешно.
- API health и bootstrap проверены; клиентская тестовая запись появилась в кабинете мастера и затем была отменена.

## PIN и начальное заполнение

Начальные настройки уже внесены. Не запускайте `yandex-cloud/seed-local.ps1` повторно: скрипт сбросит PIN и услуги. Текущий PIN доступен владельцу проекта в чате, где выполнялась настройка. При необходимости смените его в кабинете мастера → **Настройки**.

Скрипт `seed-local.ps1` хранится для будущего развёртывания. В Windows PowerShell 5.1 его запускают в отдельном процессе:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\yandex-cloud\seed-local.ps1"
```

Скрипт получает временный IAM-токен через авторизованный `yc` CLI, а PIN вводится скрыто; секреты не сохраняются в репозитории.

## Ресурсы и адреса

- YDB endpoint: `grpcs://ydb.serverless.yandexcloud.net:2135`
- YDB database path: `/ru-central1/b1gfoosu720vranirkep/etn2edhp1j5ccbqleh82`
- Cloud Function ID: `d4ecvvljgsg90r47skou`
- API Gateway ID: `d5dj2grrp1vt9orl32ec`
- API base URL: `https://d5dj2grrp1vt9orl32ec.fovt0b64.apigw.yandexcloud.net`

## Ограничение попыток входа

После пяти неверных попыток PIN с одного IP Cloud Function временно блокирует новые попытки на 15 минут. Счётчик хранится в памяти экземпляра функции, поэтому это защита от обычного подбора, а не распределённая защита от целевой атаки или DDoS.

## Текущая проверка

- `/api/health` отвечает `{"ok":true,"database":"connected"}`.
- `/api/bootstrap` отдаёт расписание и четыре услуги.
- Запись клиента появляется в кабинете мастера; проверочная запись удалена из активного расписания.
- Проверены клиентская страница и кабинет мастера на узком мобильном экране.

Cloud Functions и YDB имеют бесплатные квоты, но сверх них может взиматься плата. В консоли Yandex Cloud настройте уведомление бюджета.
