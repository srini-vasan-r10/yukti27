-- YUKTI '27 — a verification volunteer is a role in its own right.
alter table public.roles drop constraint if exists roles_role_check;
alter table public.roles add constraint roles_role_check check (
  role = any (array['super_admin','president','vice_president','events','operations','volunteer','verifier','treasurer','joint_treasurer','finance'])
);
