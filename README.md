# Золотой распорядок

Онлайн-расписание для репетитора: недельный календарь уроков, список учеников с ценами и публичная ссылка только для просмотра. Уроки длятся 60 или 90 минут и идут с 9:00 до 21:00.

Фронтенд написан на React и TypeScript и публикуется на GitHub Pages. Данные, вход и права доступа живут в Supabase. Без настроек Supabase приложение работает в локальном режиме: данные остаются в этом браузере, а войти можно с любым паролем.

## Запуск

Нужен Node.js 22.12 или новее.

```bash
npm install
npm run dev
```

## Проверки

```bash
npm run check   # все проверки сразу, их же выполняет GitHub перед публикацией
npm run build
```

| Команда | Что проверяет |
| --- | --- |
| `npm run lint` | ошибки и опасные места в коде (ESLint) |
| `npm run typecheck` | типы в коде и в тестах |
| `npm run deadcode` | неиспользуемые файлы, экспорты и зависимости (knip) |
| `npm run duplicates` | повторяющиеся куски кода и стилей (jscpd) |
| `npm run check:skills` | указатели на скиллы для Claude Code совпадают с самими скиллами |
| `npm test` | тесты |

## Устройство

| Где | Что лежит |
| --- | --- |
| `src/RootApp.tsx` | выбор между приложением и публичной страницей по адресу |
| `src/App.tsx` | экран расписания: собирает календарь, шапку и окна |
| `src/useAuth.ts` | вход и выход |
| `src/useScheduleData.ts` | загрузка и изменение уроков и учеников, откат при ошибке |
| `src/scheduleStorage.ts` | чтение и запись в Supabase или в память браузера |
| `src/lessonRules.ts`, `src/lessonPriceSync.ts` | правила времени, пересечений и цен |
| `src/calendarDates.ts`, `src/clockTime.ts`, `src/scheduleGrid.ts` | даты, время и сетка календаря |
| `src/PublicScheduleView.tsx` | публичная страница |
| `supabase/schema.sql` | таблицы, права и функции базы |
| `scripts` | подготовка картинок и указателей на скиллы |
| `AGENTS.md`, `.agents/skills` | правила и скиллы для ИИ-агентов, подхватываются при открытии проекта |
| `docs/superpowers` | решения и планы прошлых изменений |

Картинки: исходники лежат в PNG, а сайт загружает их лёгкие копии в WebP. После замены исходника выполни `npm run optimize:images`. Команда ещё растворяет низ персонажа и заново вырезает тёмного из рисунка `zhongli_transparent_cropped.png`: в `ultimate-dark.png` у него светлая кромка и дыра на щеке. Если заменишь тёмного персонажа, убери вызов `cutOutDarkCharacter` из `scripts/optimize-images.mjs`.

Как считаются цены: урок хранит свою цену. Цены ещё не начавшихся уроков следуют за текущей ценой ученика, прошедшие уроки не меняются.

## Supabase

1. Создай проект в Supabase.
2. Открой SQL Editor и выполни `supabase/schema.sql`.
3. Скопируй `.env.example` в `.env.local` и заполни:

```bash
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

4. Перезапусти dev-сервер: приложение перейдёт из локального режима в онлайн.
5. Настрой вход, как описано ниже.

Для публикации задай те же две переменные в секретах репозитория: Settings -> Secrets and variables -> Actions.

### Обновление существующего проекта

Перед публикацией новой версии повторно выполни актуальный `supabase/schema.sql` в SQL Editor. Скрипт можно запускать сколько угодно раз: он не меняет сохранённые цены уроков и права аккаунтов с email, а примеры учеников добавляет, только если список учеников пуст. Исключение: недопустимая цена урока (отрицательная или такая, что 90 минут не выражаются в целых копейках) заменяется нулём.

После этого проверь, нет ли в старых данных уроков, которые заканчиваются позже 21:00:

```sql
select id, lesson_date, lesson_time, duration_minutes
from public.lessons
where lesson_date + lesson_time + make_interval(mins => duration_minutes) > lesson_date + time '21:00';
```

## Вход и права

1. В Supabase открой Authentication -> Sign In / Providers и выключи «Allow new users to sign up». Иначе посторонний сможет зарегистрироваться и увидеть расписание, учеников и цены.
2. В Authentication -> Users создай пользователя с email и паролем.
3. Назначь ему роль в SQL Editor:

```sql
insert into public.user_roles (user_id, email, access_level)
select id, email, 'editor'
from auth.users
where email = 'teacher@example.com'
on conflict (user_id) do update set access_level = excluded.access_level;
```

| Роль | Что может |
| --- | --- |
| `editor` | читать и менять всё, управлять публичной ссылкой, скачивать резервную копию |
| `readonly` | только читать; так же работает аккаунт без назначенной роли |

Посмотреть, у кого какие права:

```sql
select users.email, coalesce(roles.access_level, 'readonly') as access_level
from auth.users as users
left join public.user_roles as roles on roles.user_id = users.id
order by access_level, users.email;
```

## Резервная копия

Редактор может скачать все занятия и учеников одним файлом: кнопка «Резервная копия» в шапке. Файл содержит личные данные, поэтому не клади его в этот публичный репозиторий.

Этот файл не включает аккаунты, роли и публичную ссылку. Полную копию базы делает [Supabase CLI](https://supabase.com/docs/guides/platform/backups):

```bash
supabase db dump --db-url "$DATABASE_URL" -f schema.sql
supabase db dump --db-url "$DATABASE_URL" --data-only -f data.sql
```

## Публичная ссылка на расписание

По ссылке без входа видны имя ученика, предмет, дата и время уроков текущей и будущих недель. Цены и заметки не передаются.

1. Войди как редактор, открой «Поделиться расписанием» и скопируй ссылку.
2. Проверь её в приватном окне браузера.
3. Если ссылка попала не тем людям, нажми «Обновить ссылку»: старая сразу перестанет работать.

Не вставляй ссылку в задачи, логи и скриншоты, доступные посторонним: она открывает расписание любому.
