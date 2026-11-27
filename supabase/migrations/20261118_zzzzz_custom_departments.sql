alter table public.profiles
  drop constraint if exists profiles_department_check;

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
    or department ~ $pattern$^[A-Z][A-Z0-9 &().'-]{1,49}$pattern$
  );
