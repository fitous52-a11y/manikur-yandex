# Маникюрная запись — отдельный сайт

Код этого сайта хранится в отдельном репозитории `fitous52-a11y/manikur-yandex`. Старый `manikur-zapis` и его Kimi API не изменяются. Консультант пока не подключён.

## Как устроено

Клиентская страница и закрытая страница мастера используют один API. Данные идут по цепочке:

GitHub Pages → API Gateway и Cloud Function в Yandex Cloud → YDB Serverless.

В GitHub находится исходный код, но не PIN мастера и не записи клиентов.

## Сайт и API

- Клиентский сайт: https://fitous52-a11y.github.io/manikur-yandex/
- Кабинет мастера: https://fitous52-a11y.github.io/manikur-yandex/#/master
- API Gateway: https://d5dj2grrp1vt9orl32ec.fovt0b64.apigw.yandexcloud.net

Клиентский сайт опубликован через GitHub Actions. Переменная `VITE_API_BASE_URL` в настройках Actions уже указывает на шлюз.

## Состояние базы

YDB, Cloud Function, API Gateway и таблицы созданы; миграция применена. База пока не содержит начальные настройки мастера и услуги, поэтому запись ещё не готова для клиентов. Инструкция по однократному заполнению находится в [yandex-cloud/DEPLOYMENT.md](yandex-cloud/DEPLOYMENT.md). Скрипт попросит задать PIN мастера скрытым вводом и использует временный токен Yandex Cloud CLI.

После заполнения надо проверить `/api/health`, `/api/bootstrap`, запись клиента и её отображение в кабинете мастера. До этих проверок ссылку не следует отправлять клиентам.
