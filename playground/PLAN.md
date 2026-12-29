# Playground verification · Проверка редактора

1. Run `npm test` from the web repository. The test server mounts the distribution at `/dc-lang-web/`. Chromium waits for LevelUp, goes offline and checks that the remaining interactions trigger no HTTP requests.
2. Open Welcome and set `show` to false. Check that the button disappears. Delete a closing brace and check that only .dc can be copied. Restore it and copy JSON.
3. Switch to Feedback, then Rewards. Compare the output using the shared ID rules. Try the phone preview and download the PNG. Reload and reopen the saved file from Recent files.

1. Запустите `npm test` в веб-репозитории. Тестовый сервер использует путь `/dc-lang-web/`. После появления LevelUp Chromium отключает сеть и проверяет отсутствие новых HTTP-запросов.
2. В Welcome смените `show` на false. Кнопка исчезнет. Удалите закрывающую скобку, проверьте, что копируется только .dc, верните скобку и скопируйте JSON.
3. Выберите Feedback, затем Rewards. Сравните результат по общим правилам ID. Проверьте узкое превью и скачайте PNG. Перезагрузите страницу и откройте сохранённый файл из списка недавних.
