-- Для версии GitHub Pages: хранение редактируемых данных профиля преподавателя.
create table if not exists site_profile (id int primary key default 1 check (id = 1), data jsonb not null default '{}');
alter table site_profile enable row level security;
create policy r_sp on site_profile for select using (true);
create policy w_sp on site_profile for all using (app_role() = 'teacher') with check (app_role() = 'teacher');
insert into site_profile (id, data) values (1, '{}') on conflict do nothing;
