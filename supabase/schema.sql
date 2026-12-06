-- Выполните этот файл целиком в Supabase: SQL Editor → New query → Run

create type user_role as enum ('teacher', 'college_admin', 'viewer');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text,
  role user_role not null default 'viewer'
);

-- при создании пользователя в Auth автоматически создаётся профиль с ролью viewer
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function app_role() returns user_role language sql stable security definer set search_path = public as $$
  select coalesce((select role from profiles where id = auth.uid()), 'viewer'::user_role)
$$;

create table subjects (id uuid primary key default gen_random_uuid(), name text not null, description text default '');
create table categories (id uuid primary key default gen_random_uuid(), name text not null, parent_id uuid references categories on delete set null);
create table students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null, group_name text, specialty text, photo text,
  archived boolean not null default false
);
create table materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null check (type in ('pdf','docx','xlsx','pptx','img','video','zip','link')),
  url text, file_path text, size bigint default 0,
  subject_id uuid references subjects on delete set null,
  student_id uuid references students on delete set null,
  category_id uuid references categories on delete set null,
  tags text[] not null default '{}',
  is_public boolean not null default true,
  uploaded_by text, uploaded_uid uuid default auth.uid(),
  status text not null default 'new' check (status in ('new','ok','fix')),
  comment text default '',
  created_at timestamptz not null default now()
);
create table news (id uuid primary key default gen_random_uuid(), title text not null, body text, created_at timestamptz not null default now());
create table activity_log (id bigserial primary key, actor_name text, action text not null, created_at timestamptz not null default now());

alter table profiles enable row level security;
alter table subjects enable row level security;
alter table categories enable row level security;
alter table students enable row level security;
alter table materials enable row level security;
alter table news enable row level security;
alter table activity_log enable row level security;

-- профили: читать только свой (или сотрудникам все); менять через интерфейс нельзя — роль не повысить самому
create policy p_read on profiles for select using (id = auth.uid() or app_role() in ('teacher','college_admin'));

-- справочники и новости: читают все, меняет только преподаватель
create policy r_subjects on subjects for select using (true);
create policy w_subjects on subjects for all using (app_role() = 'teacher') with check (app_role() = 'teacher');
create policy r_categories on categories for select using (true);
create policy w_categories on categories for all using (app_role() = 'teacher') with check (app_role() = 'teacher');
create policy r_students on students for select using (archived = false or app_role() in ('teacher','college_admin'));
create policy w_students on students for all using (app_role() = 'teacher') with check (app_role() = 'teacher');
create policy r_news on news for select using (true);
create policy w_news on news for all using (app_role() = 'teacher') with check (app_role() = 'teacher');

-- материалы: публичные видят все, остальные — преподаватель и администрация; менять может только преподаватель
create policy r_materials on materials for select using (is_public or app_role() in ('teacher','college_admin'));
create policy w_materials on materials for all using (app_role() = 'teacher') with check (app_role() = 'teacher');

-- журнал: видят и пишут преподаватель и администрация
create policy r_log on activity_log for select using (app_role() in ('teacher','college_admin'));
create policy w_log on activity_log for insert with check (app_role() in ('teacher','college_admin'));

-- администрация меняет только отметку проверки и комментарий — через эту функцию
create function review_material(mid uuid, new_status text, note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if app_role() <> 'college_admin' then raise exception 'Нет доступа'; end if;
  if new_status not in ('new','ok','fix') then raise exception 'Неверный статус'; end if;
  update materials set status = new_status, comment = note where id = mid;
  insert into activity_log (actor_name, action)
    values ((select name from profiles where id = auth.uid()), 'Проверка: ' || new_status || ' — ' || (select title from materials where id = mid));
end $$;

-- файловое хранилище (закрытое, лимит 50 МБ)
insert into storage.buckets (id, name, public, file_size_limit)
values ('materials', 'materials', false, 52428800) on conflict (id) do nothing;

create policy s_insert on storage.objects for insert with check (bucket_id = 'materials' and app_role() = 'teacher');
create policy s_delete on storage.objects for delete using (bucket_id = 'materials' and app_role() = 'teacher');
create policy s_read on storage.objects for select using (
  bucket_id = 'materials' and exists (
    select 1 from public.materials m
    where m.file_path = name and (m.is_public or app_role() in ('teacher','college_admin'))
  )
);

-- стартовые данные (можно удалить)
insert into subjects (name, description) values
  ('Информационные технологии', 'Основы работы с ПК, офисные пакеты'),
  ('Основы программирования', 'Алгоритмы и языки программирования');
