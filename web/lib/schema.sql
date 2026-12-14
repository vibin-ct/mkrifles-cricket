-- Same tables the Streamlit app created (app.py). Used to set up the local demo/test database.
-- Production already has these tables; anything added later (login_attempts, indexes) is also
-- created there by ensureSchema() in lib/db.ts, the first time each server instance connects.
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
