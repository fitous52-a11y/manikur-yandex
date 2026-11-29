# Запуск на Yandex Cloud

Эта инструкция разворачивает отдельный сайт из `fitous52-a11y/manikur-yandex`. Существующий `fitous52-a11y/manikur-zapis` и его Kimi API остаются без изменений.

## Что понадобится

- Доступ к Yandex Cloud: облако, каталог и подключённый платёжный аккаунт.
- Доступ на запись в `fitous52-a11y/manikur-yandex`; существующий Kimi-репозиторий использовать нельзя.
- Адрес API Gateway после его создания.

У YDB Serverless есть ежемесячный бесплатный объём: 1 млн Request Units и 1 ГБ хранения; у Cloud Functions — 1 млн вызовов и 10 ГБ·ч вычислений. Использование сверх бесплатного объёма тарифицируется. Перед созданием ресурсов проверьте состояние платёжного аккаунта и установите бюджетное уведомление.

## 1. Создать базу YDB

1. В консоли Yandex Cloud выберите облако и каталог.
2. Создайте базу Managed Service for YDB в режиме **Serverless**.
3. Откройте сведения о базе и сохраните значения **Endpoint** и **Database path**. Это адреса подключения, не секреты.
4. В редакторе запросов этой базы выполните SQL из `migrations/001_init.sql`.

## 2. Создать сервисный аккаунт

Создайте аккаунт `manikur-booking-api`. Дайте ему роль `ydb.editor` на конкретную базу, не на всё облако. Этот аккаунт будет подключён к Cloud Function. Для API Gateway назначьте ему же роль `functions.functionInvoker` на функцию, чтобы шлюз мог её вызвать.

Для начального заполнения базы с компьютера нужен ключ этого аккаунта. Создайте ключ в консоли, сохраните файл за пределами репозитория и не отправляйте его в GitHub или чат.

## 3. Заполнить настройки и услуги

Установите Node.js и откройте PowerShell. Перейдите в `yandex-cloud/function`, установите пакет `ydb-sdk`, затем задайте переменные на время сеанса и запустите `node seed.js`:

```powershell
$env:ENDPOINT = "<Endpoint из карточки базы>"
$env:DATABASE = "<Database path из карточки базы>"
$env:INITIAL_MASTER_PIN = "<ваш PIN из 6–8 цифр>"
$env:YDB_SERVICE_ACCOUNT_KEY_FILE_CREDENTIALS = "<полный путь к файлу ключа вне репозитория>"
node seed.js
```

Удалите временные переменные после заполнения:

```powershell
Remove-Item Env:ENDPOINT, Env:DATABASE, Env:INITIAL_MASTER_PIN, Env:YDB_SERVICE_ACCOUNT_KEY_FILE_CREDENTIALS
```

Запустите `seed.js` только один раз: повторный запуск сбрасывает настройки и PIN на начальные.

## 4. Развернуть Cloud Function

1. Создайте функцию Node.js `manikur-booking-api` и загрузите архив `booking-function.zip` из этой папки.
2. Укажите точку входа `index.handler`, память 512 МБ и тайм-аут 30 секунд.
3. Выберите сервисный аккаунт `manikur-booking-api`.
4. Задайте переменные окружения `ENDPOINT`, `DATABASE` и `ALLOWED_ORIGIN=https://fitous52-a11y.github.io`.
5. Создайте версию функции и проверьте логи установки `ydb-sdk`.

## 5. Создать API Gateway

1. Откройте `api-gateway.yaml` и замените `REPLACE_WITH_FUNCTION_ID` и `REPLACE_WITH_INVOKER_SERVICE_ACCOUNT_ID` на значения из консоли.
2. Создайте API Gateway, вставив отредактированную спецификацию. Шлюз передаёт все `/api/...` запросы в функцию.
3. Скопируйте HTTPS URL шлюза и проверьте `https://<gateway-url>/api/health`. Успех: `{"ok":true,"database":"connected"}`.

## 6. Опубликовать клиентскую страницу

Для репозитория `fitous52-a11y/manikur-yandex` включите GitHub Pages с источником GitHub Actions. Задайте Actions Variable `VITE_API_BASE_URL` равным базовому URL Gateway.

Ожидаемая публичная ссылка: `https://fitous52-a11y.github.io/manikur-yandex/`. Кабинет мастера: `https://fitous52-a11y.github.io/manikur-yandex/#/master`.

## Проверка перед передачей ссылки клиентам

- `GET /api/health` подтверждает подключение к YDB.
- `/api/bootstrap` возвращает четыре услуги и заданное расписание.
- Создание записи отображается и на клиентской странице, и в кабинете мастера.
- Два одновременных запроса на одно время не создают двойную запись.
- Проверены CORS, отмена записи, блокировка времени, изменение PIN и просмотр сайта на телефоне.
- Опубликованный фронтенд больше не содержит адреса `kimi.place`.
