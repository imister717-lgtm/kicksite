-- ОБНОВЛЕНИЕ 1. Выполните ОДИН раз в SQL Editor (schema.sql повторно запускать НЕ нужно).
alter table materials add column if not exists competencies text[] not null default '{}';
alter table students add column if not exists archived_at timestamptz;

create table if not exists achievements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'другое',
  level text not null default 'колледж',
  achieved_on date not null default current_date,
  description text default '',
  student_id uuid references students on delete cascade,   -- пусто = достижение преподавателя
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);
alter table achievements enable row level security;
create policy r_ach on achievements for select using (is_public or app_role() in ('teacher','college_admin'));
create policy w_ach on achievements for all using (app_role() = 'teacher') with check (app_role() = 'teacher');

-- фото студентов (до 5 МБ)
insert into storage.buckets (id, name, public, file_size_limit) values ('photos', 'photos', true, 5242880) on conflict (id) do nothing;
create policy ph_insert on storage.objects for insert with check (bucket_id = 'photos' and app_role() = 'teacher');
create policy ph_update on storage.objects for update using (bucket_id = 'photos' and app_role() = 'teacher');
create policy ph_delete on storage.objects for delete using (bucket_id = 'photos' and app_role() = 'teacher');

-- закрытое хранилище резервных копий (доступно только серверу по service-ключу)
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;
