-- MK Rifles app: a separate set of tables in the same Supabase database.
-- Run once in Supabase > SQL Editor, as one script. It never reads or changes the old app's tables (schema "public").
--
-- BEFORE RUNNING: replace PASTE-PASSWORD-HERE below with a new password of your own:
-- letters and numbers only, at least 24 characters. Keep it: it goes into the app's DATABASE_URL on Vercel.
begin;

do $$
declare
  pw text := 'PASTE-PASSWORD-HERE';
begin
  if pw !~ '^[A-Za-z0-9]{24,}$' then
    raise exception 'Choose a password first: letters and numbers only, at least 24 characters.';
  end if;
  if exists (select 1 from pg_roles where rolname = 'mkr_app') then
    execute format('alter role mkr_app with login password %L', pw);
  else
    execute format('create role mkr_app with login password %L', pw);
  end if;
end $$;

-- The app's own login. It owns the schema "mkr_app", always works in it, and gets no rights on the old app's tables.
grant mkr_app to current_user;
create schema if not exists mkr_app authorization mkr_app;
alter role mkr_app set search_path = mkr_app;

set local role mkr_app;
set local search_path = mkr_app;

create table if not exists teams (id serial primary key, name varchar(100) not null unique);
create table if not exists players (id serial primary key, team_id int not null references teams(id),
  name varchar(100) not null, contact varchar(100) default '', active boolean default true,
  role varchar(10) default '', unique (team_id, name));
create table if not exists sessions (id serial primary key, team_id int not null references teams(id),
  session_date date not null, venue varchar(100) not null default '', fee double precision default 0,
  notes text default '', unique (team_id, session_date, venue));
create table if not exists session_players (id serial primary key, session_id int not null references sessions(id),
  player_id int not null references players(id), attended boolean not null default false,
  paid boolean not null default false, amount_paid double precision default 0, paid_date date,
  unique (session_id, player_id));
create index if not exists ix_session_players_player_id on session_players (player_id);
create table if not exists tournaments (id serial primary key, name varchar(100) not null unique,
  season varchar(20) default '', active boolean default true);
create table if not exists matches (id serial primary key, tournament_id int not null references tournaments(id),
  team_id int not null references teams(id), match_date date not null, opponent varchar(100) not null default '',
  venue varchar(100) default '', home_away varchar(10) default 'Home', notes text default '',
  unique (tournament_id, team_id, match_date, opponent));
create index if not exists ix_matches_team_id on matches (team_id);
create table if not exists match_players (id serial primary key, match_id int not null references matches(id),
  player_id int not null references players(id), unique (match_id, player_id));
create index if not exists ix_match_players_player_id on match_players (player_id);
create table if not exists settings (name varchar(50) primary key, value text default '');
-- Wrong-password counts per area + visitor (IP stored only as a hash), so the limit holds across server instances.
create table if not exists login_attempts (key varchar(120) primary key, fails int not null default 0,
  locked_until timestamptz, updated_at timestamptz not null default now());
-- Personal accounts (Phase 1). Email is stored lower-case. Status: pending | approved | rejected.
-- Role switches: captain (Team), nets (Nets), admin (everything). session_version goes up to sign a member out everywhere.
create table if not exists members (id serial primary key, email varchar(254) not null unique, name varchar(100) not null,
  phone varchar(30) not null default '', pw_hash text not null, status varchar(10) not null default 'pending',
  is_captain boolean not null default false, is_nets boolean not null default false, is_admin boolean not null default false,
  player_id int references players(id) on delete set null, session_version int not null default 1,
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by int, last_seen_at timestamptz);
create index if not exists ix_members_player_id on members (player_id);
create index if not exists ix_members_status on members (status);
-- One-time password reset links (only a hash of the link is kept).
create table if not exists reset_tokens (token_hash char(64) primary key, member_id int not null references members(id) on delete cascade,
  expires_at timestamptz not null, used_at timestamptz, created_by int);
create index if not exists ix_reset_tokens_member_id on reset_tokens (member_id);
-- Who approved, changed or removed whom, and when. Ids only.
create table if not exists audit_log (id serial primary key, at timestamptz not null default now(), actor_id int,
  action varchar(40) not null, target_id int, detail text not null default '');
-- Phones that turned on notifications (the browser's push address and keys). Deleted with the account.
create table if not exists push_subscriptions (id serial primary key, member_id int not null references members(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null, created_at timestamptz not null default now());
create index if not exists ix_push_subscriptions_member_id on push_subscriptions (member_id);
-- Players' replies to a nets session: 'in' (available) or 'out' (not available).
create table if not exists session_replies (session_id int not null references sessions(id) on delete cascade,
  player_id int not null references players(id) on delete cascade, reply varchar(3) not null, at timestamptz not null default now(),
  primary key (session_id, player_id));
create index if not exists ix_session_replies_player_id on session_replies (player_id);
create index if not exists ix_sessions_session_date on sessions (session_date);
create index if not exists ix_matches_match_date on matches (match_date);
create index if not exists ix_audit_log_target_id on audit_log (target_id);
-- Who set Came / Paid: 'player' (I've paid, Available) or 'manager'. Empty for rows from before accounts.
alter table session_players add column if not exists attended_by varchar(10);
alter table session_players add column if not exists paid_by varchar(10);
alter table session_players add column if not exists paid_marked_at timestamptz;
-- Match fees: a fixed amount per player for each match, and who has paid it.
alter table matches add column if not exists fee numeric(10,2);
alter table match_players add column if not exists paid boolean;
alter table match_players add column if not exists amount_paid numeric(10,2);
alter table match_players add column if not exists paid_date date;
alter table match_players add column if not exists paid_by varchar(10);
alter table match_players add column if not exists paid_marked_at timestamptz;
-- What reminder went to whom on which day, so nobody gets the same one twice in a day.
create table if not exists notification_log (member_id int not null references members(id) on delete cascade,
  kind varchar(20) not null, ref int not null, day date not null, primary key (member_id, kind, ref, day));

reset role;
commit;

-- Check. Expected: app_tables = 15, old_app_tables_reachable = 0.
select
  (select count(*) from pg_tables where schemaname = 'mkr_app') as app_tables,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and has_table_privilege('mkr_app', c.oid, 'select, insert, update, delete, truncate')) as old_app_tables_reachable;
