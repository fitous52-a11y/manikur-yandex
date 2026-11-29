# Развёртывание отдельного сайта

Репозиторий: `fitous52-a11y/manikur-yandex`. Старый сайт `manikur-zapis` и его API не меняются.

## Уже создано

- YDB Serverless: `manikur-booking-db`; миграция `migrations/001_init.sql` применена.
- Cloud Function: `manikur-booking-api`; YDB endpoint и database path заданы в её окружении.
- API Gateway: `https://d5dj2grrp1vt9orl32ec.fovt0b64.apigw.yandexcloud.net`.
- GitHub Pages: `https://fitous52-a11y.github.io/manikur-yandex/`.
- GitHub Actions variable `VITE_API_BASE_URL` настроена на адрес API Gateway; повторная сборка Pages завершилась успешно.

## Что осталось для запуска записей

Таблицы созданы, но базовые настройки мастера и услуги ещё не записаны в БД. Пока это не сделано, API не отдаёт страницу записи. Начальное заполнение выполняется **один раз** скриптом `yandex-cloud/seed-local.ps1`.

1. Откройте PowerShell в корне загруженного репозитория.
2. В Windows PowerShell 5.1 запустите скрипт в отдельном процессе с обходом политики только для этого процесса:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\yandex-cloud\seed-local.ps1"
```

3. Введите уникальный PIN мастера длиной 6–8 цифр в скрытый запрос. Скрипт получает временный IAM-токен через авторизованный `yc` CLI, передаёт его SDK только на время работы и удаляет временные переменные после выполнения. PIN и токен не пишутся в GitHub и файлы.

Скрипт требует установленного `ydb-sdk` в `yandex-cloud/function` и успешно авторизованного `yc` CLI (`yc init`). Не запускайте его повторно после успешного заполнения: он сбросит PIN и стандартные услуги.

## Ресурсы и адреса

- YDB endpoint: `grpcs://ydb.serverless.yandexcloud.net:2135`
- YDB database path: `/ru-central1/b1gfoosu720vranirkep/etn2edhp1j5ccbqleh82`
- Cloud Function ID: `d4ecvvljgsg90r47skou`
- API Gateway ID: `d5dj2grrp1vt9orl32ec`
- API base URL: `https://d5dj2grrp1vt9orl32ec.fovt0b64.apigw.yandexcloud.net`

## Проверка после заполнения БД

Откройте `<API base URL>/api/health`: ответ должен быть `{"ok":true,"database":"connected"}`. `/api/bootstrap` должен вернуть настройки рабочего времени и четыре услуги. Затем проверьте клиентскую запись и её отображение в кабинете мастера.

Cloud Functions и YDB имеют бесплатные квоты, но сверх них может взиматься плата. В консоли Yandex Cloud настройте уведомление бюджета.
