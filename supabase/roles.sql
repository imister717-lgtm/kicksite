-- Выполните ПОСЛЕ того, как создали двух пользователей в Authentication → Users.
-- Замените email на настоящие.
update profiles set role = 'teacher',       name = 'Хайрова Л. Н.' where id = (select id from auth.users where email = 'tomaz1953@mail.ru');
