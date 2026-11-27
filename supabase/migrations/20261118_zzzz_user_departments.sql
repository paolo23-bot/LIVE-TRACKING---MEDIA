alter table public.profiles
  add column if not exists department text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_department_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_department_check
      check (
        department is null
        or department in (
          'Engineering',
          'Finance',
          'Provincial',
          'OGM',
          'COA',
          'Admin',
          'Legal',
          'PMO',
          'Public Affairs',
          'Sports',
          'Merchandising',
          'PPS',
          'Corplan',
          'DMIS',
          'news',
          'PTEA'
        )
      );
  end if;
end;
$$;
