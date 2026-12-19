-- ====================================================================
-- YUKTI - the event list as data
--
-- Every field of every track lives here now, not in the bundle: title,
-- domain, description, rounds, team size, fee, prize, POC, eligibility,
-- date and an archived flag. The console adds, edits and archives; the
-- site reads the table. The JSON stays as the fallback for a page that
-- cannot reach the database.
--
-- Safe to run twice.
-- ====================================================================

create table if not exists public.events (
  id             text primary key,
  edition_number integer not null default 29,
  type           text not null default 'man',
  num            text default '',
  title          text not null,
  domain         text default '',
  description    text default '',
  rounds         jsonb not null default '[]'::jsonb,
  team_label     text default '',
  team_min       integer default 1,
  team_max       integer default 1,
  fee_amount     numeric(10,2) default 0,
  prize          text default '',
  poc            text default '',
  eligibility    jsonb not null default '{}'::jsonb,
  event_date     date,
  archived       boolean not null default false,
  sort_order     integer not null default 0,
  updated_by     text,
  updated_at     timestamptz not null default now()
);

create index if not exists events_edition_idx on public.events (edition_number, sort_order);

alter table public.events enable row level security;

drop policy if exists events_public_read on public.events;
create policy events_public_read on public.events
  for select to anon, authenticated using (true);

drop policy if exists events_console_write on public.events;
create policy events_console_write on public.events
  for all to authenticated
  using (public.is_console_member())
  with check (public.is_console_member());

-- Seed the current edition from the shipped dataset, once.
insert into public.events (id, type, num, title, domain, description, rounds, team_label, team_min, team_max, fee_amount, prize, poc, eligibility, event_date, sort_order)
values
('the-apex-manager', 'man', '01', 'THE APEX MANAGER', 'Flagship Leadership (Mr. & Ms. YUKTI)', 'The ultimate test of executive composure, strategic acumen, crisis diplomacy, and multidimensional leadership to crown Mr. & Ms. YUKTI.', '[{"name": "Round 1: Cognitive Inquisitor", "desc": "Psychometric stress testing, quick decision matrices, and corporate acumen round."}, {"name": "Round 2: Boardroom Crucible", "desc": "Live simulation resolving acute organizational crises under extreme time flux."}, {"name": "Round 3: The Grand Proscenium Defense", "desc": "Executive defense and visionary defense before a jury of distinguished corporate leaders."}]'::jsonb, 'Individual (1 Member)', 1, 1, 350, '₹15,000', 'Lakshmi Narasimhan · 94877 30749, Madhumidhra · 99948 56965', '{"targetAudience": "MBA / PGDM / Final Year UG", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 0),
('fintorum', 'man', '02', 'FINTORUM', 'Finance & Wealth Architecture', 'High-velocity financial valuation, distressed asset restructuring, derivative hedging, and boardroom capital pitch.', '[{"name": "Round 1: Quantitative Screener", "desc": "Algorithmic corporate valuation, portfolio rebalancing, and financial analytics."}, {"name": "Round 2: Distressed M&A Sprint", "desc": "Structuring an aggressive cross-border buyout and tax-optimized restructuring plan."}, {"name": "Round 3: Angel & Institutional Pitch", "desc": "Defending capital deployment before veteran investment bankers."}]'::jsonb, 'Team of 2 to 3', 2, 3, 350, '₹20,000', 'Vishnu · 89395 81293, Gunasree · 63812 81862', '{"targetAudience": "Undergraduate & Postgraduate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 1),
('datavista', 'man', '03', 'DATAVISTA', 'Data Analytics & Strategic Intelligence', 'Translating unstructured Big Data, machine predictive models, and business intelligence into decisive corporate advantage.', '[{"name": "Round 1: Algorithmic Synthesis", "desc": "Statistical exploration, cleansing high-noise enterprise datasets, and hypothesis validation."}, {"name": "Round 2: Predictive Dashboard Sprint", "desc": "Building predictive business intelligence narratives under time constraints."}, {"name": "Round 3: Executive Intelligence Brief", "desc": "Presenting data-driven strategic interventions to senior analytics directors."}]'::jsonb, 'Team of 2 to 4', 2, 4, 350, '₹20,000', 'Madhuvarshini · 89397 59393, Martin N · 63695 48461', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 2),
('emporia', 'man', '04', 'EMPORIA', 'Strategic Marketing & Brand Dominance', 'Navigating market disruption, omnichannel growth hacking, consumer neuromarketing, and brand repositioning.', '[{"name": "Round 1: Consumer Insight Lab", "desc": "Decoding subcultural consumer psychographics and viral marketing mechanics."}, {"name": "Round 2: Guerrilla Campaign Launch", "desc": "Designing a 360-degree digital and offline turnaround campaign."}, {"name": "Round 3: Brand War Crucible", "desc": "Live courtroom-style brand defense and counter-positioning warfare."}]'::jsonb, 'Individual or up to 3 members', 1, 3, 350, '₹20,000', 'Khatheeja · 88709 38858, Malar · 70100 74546', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 3),
('roster-edge', 'man', '05', 'ROSTER EDGE', 'Human Capital & Strategic Negotiation', 'Managing collective bargaining, corporate union standoffs, AI talent transformation, and high-stakes executive retention.', '[{"name": "Round 1: Cultural Fitment & Policy Sprint", "desc": "Formulating modern remote-first human capital frameworks and diversity metrics."}, {"name": "Round 2: The Negotiation Arena", "desc": "Multi-stakeholder bilateral bargaining simulation against aggressive labor mediators."}, {"name": "Round 3: Boardroom Retention Defense", "desc": "Preventing hostile corporate talent poaching with equity architectures."}]'::jsonb, 'Team of 2 to 3', 2, 3, 350, '₹18,000', 'Anusha · 98941 20383, Sujayaa · 83004 04905', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 4),
('optimize', 'man', '06', 'OPTIMIZE', 'Supply Chain & Operations Excellence', 'Restructuring distressed global supply chains, bottleneck eradication, lean manufacturing, and real-time logistics optimization.', '[{"name": "Round 1: Six Sigma Diagnostic", "desc": "Root-cause bottleneck discovery and algorithmic warehouse queue modeling."}, {"name": "Round 2: The Black Swan Supply Shock", "desc": "Navigating canal blockages, geopolitical embargoes, and port strikes in real-time."}, {"name": "Round 3: Green Logistics Blueprint", "desc": "Presenting sustainable, zero-emission supply line networks to operational executives."}]'::jsonb, 'Team of 3 to 4', 3, 4, 350, '₹18,000', 'Dhananjeyan · 89030 64557, Varshaa · 95002 02205', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 5),
('quorum-quest', 'man', '07', 'BIZZ-QUIZ', 'Business Quiz', 'South India''s most intellectually electrifying battle of corporate encyclopedias, brand trivia, market history, and economic anomalies.', '[{"name": "Round 1: Rapid Crossfire Written Prelims", "desc": "30 intense audio-visual questions testing corporate history, brand logos, and trade trivia."}, {"name": "Round 2: Buzzer Grid & Steal Matrix", "desc": "Speed-round buzzer arena with negative marking and strategic clue unmasking."}, {"name": "Round 3: The Grand Quorum Finals", "desc": "On-stage multimedia quiz finale testing global economic scandals and corporate empires."}]'::jsonb, 'Team of 2', 2, 2, 350, '₹18,000', 'Rashmika · 63802 22375, Muhammad Noohu Nussair · 75984 50597', '{"targetAudience": "Open to All College Students", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 6),
('founder-sandbox', 'man', '08', 'FOUNDER SANDBOX', 'Startup Incubation & Venture Pitch', 'Transform zero-to-one prototypes into venture-fundable enterprises under rapid investor scrutiny and market reality checks.', '[{"name": "Round 1: Pitch Deck Screening", "desc": "Evaluation of problem-solution fit, TAM expansion, and unique unit economics."}, {"name": "Round 2: The Investor Shark Pen", "desc": "Hard-hitting valuation grill and stress-testing customer acquisition unit costs."}, {"name": "Round 3: Demo Day Finals", "desc": "Final term-sheet presentation to seed investors, venture capitalists, and incubation heads."}]'::jsonb, 'Team of 2 to 4', 2, 4, 350, '₹15,000', 'Viswa · 99768 57873, Pethish · 94880 91055', '{"targetAudience": "All Collegiate Scholars & Innovators", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 7),
('mindjack', 'man', '09', 'MINDJACK', 'Strategic Game Theory & Cognitive Trials', 'An unpredictable arena of behavioural psychology, game theory dilemmas, asymmetric negotiations, and mental dexterity.', '[{"name": "Round 1: The Prisoner''s Matrix", "desc": "Iterated game theory challenges testing trust, bluffing, and risk calibration."}, {"name": "Round 2: Asymmetric Market Simulation", "desc": "Trading under insider information asymmetry and speculative artificial bubbles."}, {"name": "Round 3: The Master Strategist Gauntlet", "desc": "High-velocity live cognitive boardroom face-off."}]'::jsonb, 'Team of 3', 3, 3, 350, '₹15,000', 'Maathavan · 89398 60865, Subash · 78258 52160', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 8),
('ipl-auction', 'man', '10', 'IPL AUCTION', 'Sports Analytics & Bidding Economics', 'Build the championship franchise squad balancing purse budgets, player analytics, RTM cards, and real-time bidding wars.', '[{"name": "Round 1: Cricket Analytics Trivia", "desc": "Statistical screening testing player form, pitch conditions, and historical match stats."}, {"name": "Round 2: The Live Mega Auction", "desc": "High-decibel bidding war with dynamic purse deductions, foreign quota limits, and stealth bids."}, {"name": "Round 3: Tactical Squad Validation", "desc": "Simulated match-play analysis defending squad composition against simulated league scenarios."}]'::jsonb, 'Team of 3 to 5', 3, 5, 350, '₹15,000', 'Jai Suriyaa · 93638 79190, Vigneshwaran · 97912 10678', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-29', 9),
('pivot-or-perish-reboot', 'man', '11', 'PIVOT OR PERISH: REBOOT', 'Turnaround Strategy & Crisis Transformation', 'Rescue sinking conglomerate giants on the brink of bankruptcy through radical strategic pivots and operational transformation.', '[{"name": "Round 1: Post-Mortem Diagnostics", "desc": "Dissecting failed business models, balance-sheet toxicities, and obsolete revenue channels."}, {"name": "Round 2: 72-Hour Turnaround Plan", "desc": "Executing an aggressive product, market, and branding overhaul under simulated capital shortages."}, {"name": "Round 3: Creditors & Stakeholder Defense", "desc": "Selling the reboot blueprint to skeptical institutional creditors and board members."}]'::jsonb, 'Team of 4', 4, 4, 350, '₹15,000', 'Varun Velraj R · 99446 67521, Ram Prasadh · 87783 99718', '{"targetAudience": "All Collegiate Scholars", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-29', 10),
('meltyrag', 'cul', '01', 'MELTYRAG', '', 'Some sing songs. Others make you feel every note. A platform for solo vocalists to share their individual style, from a soulful ballad to a high-energy number.', '[{"name": "Round 1: Voice Check (Online)", "desc": ""}, {"name": "Round 2: Live Frequency (On Stage)", "desc": ""}]'::jsonb, 'Solo (1 Member)', 1, 1, 250, '₹7,000', 'Jeevithaa · 63851 52409, Harini S · 99403 58999', '{"targetAudience": "Open to All College Vocalists", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 11),
('riff-rumbles', 'cul', '02', 'RIFF RUMBLES', '', 'Real music. Real crowd. No algorithm! Loud amps, live drums and a crowd on its feet. Gather your crew, let your instruments do the talking and fill the hall with a sound that is entirely your own.', '[{"name": "Round 1: Glimpse of Rumble (Online)", "desc": ""}, {"name": "Round 2: Battle of Bands (Live)", "desc": ""}]'::jsonb, 'Team of 5 to 10', 5, 10, 300, '₹18,000', 'Stephen Kumar · 77085 76565, Rishii Sai · 79040 61030', '{"targetAudience": "Collegiate & Independent Bands", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-29', 12),
('floor-faceoff', 'cul', '03', 'FLOOR FACEOFF', '', 'No script. No set routine. Just move! Confidence, creativity and attitude decide who stands tall when raw talent meets sheer drive.', '[{"name": "Performance: Adaptune (Floor Faceoff)", "desc": ""}]'::jsonb, 'Solo (1 Member)', 1, 1, 250, '₹7,000', 'Sakthi Shatvika · 73390 25272, Ashwini · 93455 80657', '{"targetAudience": "All Collegiate Dancers", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 13),
('groove-gala', 'cul', '04', 'GROOVE GALA', '', 'Break the code. Own the beat! Bring your sharpest moves and tightest rhythm and let the whole team perform in sync, from traditional floor touch and powerful kuthu beats to creative freestyle.', '[{"name": "Performance Styles: Freestyle or Traditional", "desc": ""}]'::jsonb, 'Team of 5 to 10', 5, 10, 300, '₹18,000', 'Shamini · 63811 10470, Mohammed Thameem · 70100 14201', '{"targetAudience": "Collegiate Dance Troupes", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 14),
('rampherit', 'cul', '05', 'RAMPHERIT', '', 'Every thread tells a story. Every craft carries a legacy. Choose one real Indian craft or occupation, honour the hands behind it, and bring its story to the ramp through fashion, creativity and cultural expression.', '[{"name": "Round 1: The Ramp Walk", "desc": ""}, {"name": "Round 2: Behind the Look", "desc": ""}]'::jsonb, 'Team of 4 to 6', 4, 6, 300, '₹15,000', 'Hema Ishwarya · 88382 91972, Harsha · 88259 99892', '{"targetAudience": "All Collegiate Artists & Designers", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-28', 15),
('adgenix', 'cul', '06', 'ADGENIX', '', 'Big ideas. Bold expressions. Lasting impressions! A stage for imaginative minds who can turn a concept into a pitch people notice, where originality takes centre stage.', '[]'::jsonb, 'Team of 4 to 6', 4, 6, 250, '₹15,000', 'Nishanth · 72001 97649, Vigneshwaran S A · 99418 97707', '{"targetAudience": "All Collegiate Performers", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 16),
('cineverse', 'cul', '07', 'CINEVERSE', '', 'Lights, Camera, Cinema Mania! A lively tribute to Tamil film culture. Revisit favourite memes, take on surprise challenges and prove that your cinema knowledge is blockbuster material.', '[{"name": "Round 1: Cine Quiz: Meme Mania", "desc": ""}, {"name": "Round 2: Digital Spin: Reel Roulette", "desc": ""}, {"name": "Round 3: Build Your Blockbuster with ₹10 Crore (Final)", "desc": ""}]'::jsonb, 'Team of 3', 3, 3, 200, '₹8,000', 'Arun · 75400 38219, Janane R K · 97903 47531', '{"targetAudience": "All Collegiate Film Enthusiasts", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 17),
('frame-x', 'cul', '08', 'FRAME X', '', 'Think creatively. Market differently. Make the ordinary extraordinary! Put innovation, branding and persuasive communication to the test and prove that every product has a story worth telling.', '[{"name": "Round 1: Launch Sequence", "desc": ""}, {"name": "Round 2: Junk to Jackpot", "desc": ""}, {"name": "Round 3: Crazy Creation (Final)", "desc": ""}]'::jsonb, 'Team of 2 to 4', 2, 4, 250, '₹10,000', 'Anish · 90032 77735, Brindha · 89257 06424', '{"targetAudience": "All Collegiate Content Creators", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 18),
('rolling-shutter', 'cul', '09', 'ROLLING SHUTTER', '', 'See what a machine can''t. A contest of visual storytelling, where perspective and imagination turn ordinary moments into lasting memories.', '[{"name": "Round 1: Optical Illusion", "desc": ""}, {"name": "Round 2: The Frame Quest", "desc": ""}, {"name": "Round 3: Emotion Engine (Final)", "desc": ""}]'::jsonb, 'Team of 2 to 3', 2, 3, 250, '₹8,000', 'Sowmya · 93853 89860, Praveen · 93849 91464', '{"targetAudience": "All Collegiate Photographers", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 19),
('operation-z', 'cul', '10', 'OPERATION Z', '', 'Look deeper. The truth hides in layers. Enter a mystery of hidden truths and surprising turns, where every clue narrows the search. Trust your instincts, observe closely and work as a team to uncover what lies beneath.', '[{"name": "Stage 1: The Signal Hunt", "desc": ""}, {"name": "Stage 2: The Final Inference", "desc": ""}]'::jsonb, 'Team of 2 to 3', 2, 3, 150, '₹5,000', 'Rahul Jebaraj · 82817 48310, Suganya · 63818 03416', '{"targetAudience": "Open to All College Students", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-30', 20),
('hackathon-nexus', 'man', '12', 'HACKATHON', 'AI for Business Reinvention', 'Beyond limits, reinvent possibilities.', '[]'::jsonb, 'Team of 2 to 3', 2, 3, 500, '₹50,000', 'Gabriah · 75581 87784, Preethi Rathna · 98658 84480', '{"targetAudience": "Engineering students, UG and PG", "idCardRequired": true, "bonafideCertificateRequired": false}'::jsonb, '2027-01-29', 21)
on conflict (id) do nothing;

-- Carry over anything the old per-field overrides held, so no edit is lost.
update public.events e set
  fee_amount = coalesce(o.fee_amount, e.fee_amount),
  team_label = coalesce(nullif(o.team_label,''), e.team_label),
  team_min   = coalesce(o.team_min, e.team_min),
  team_max   = coalesce(o.team_max, e.team_max),
  prize      = coalesce(nullif(o.prize,''), e.prize),
  poc        = coalesce(nullif(o.poc,''), e.poc)
from public.event_overrides o
where o.event_id = e.id;

/* -- write it: one event, whole row ---------------------------- */
create or replace function public.save_event(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row public.events%rowtype;
begin
  if not public.is_console_member() then raise exception 'not a console member'; end if;
  if coalesce(trim(p->>'id'),'') = '' then raise exception 'an event needs an id'; end if;
  if coalesce(trim(p->>'title'),'') = '' then raise exception 'an event needs a title'; end if;

  insert into public.events (
    id, edition_number, type, num, title, domain, description, rounds,
    team_label, team_min, team_max, fee_amount, prize, poc, eligibility,
    event_date, archived, sort_order, updated_by, updated_at
  ) values (
    trim(p->>'id'),
    coalesce(nullif(p->>'edition_number','')::int, 29),
    coalesce(nullif(p->>'type',''), 'man'),
    coalesce(p->>'num',''),
    trim(p->>'title'),
    coalesce(p->>'domain',''),
    coalesce(p->>'description',''),
    coalesce(p->'rounds', '[]'::jsonb),
    coalesce(p->>'team_label',''),
    coalesce(nullif(p->>'team_min','')::int, 1),
    coalesce(nullif(p->>'team_max','')::int, 1),
    coalesce(nullif(p->>'fee_amount','')::numeric, 0),
    coalesce(p->>'prize',''),
    coalesce(p->>'poc',''),
    coalesce(p->'eligibility', '{}'::jsonb),
    nullif(p->>'event_date','')::date,
    coalesce((p->>'archived')::boolean, false),
    coalesce(nullif(p->>'sort_order','')::int, 0),
    nullif(trim(coalesce(p->>'updated_by','')), ''),
    now()
  )
  on conflict (id) do update set
    edition_number = excluded.edition_number,
    type           = excluded.type,
    num            = excluded.num,
    title          = excluded.title,
    domain         = excluded.domain,
    description    = excluded.description,
    rounds         = excluded.rounds,
    team_label     = excluded.team_label,
    team_min       = excluded.team_min,
    team_max       = excluded.team_max,
    fee_amount     = excluded.fee_amount,
    prize          = excluded.prize,
    poc            = excluded.poc,
    eligibility    = excluded.eligibility,
    event_date     = excluded.event_date,
    archived       = excluded.archived,
    sort_order     = excluded.sort_order,
    updated_by     = excluded.updated_by,
    updated_at     = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.save_event(jsonb) from public;
grant execute on function public.save_event(jsonb) to authenticated;

/* -- archive / restore ---------------------------------------- */
create or replace function public.set_event_archived(p_event_id text, p_archived boolean, p_by text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row public.events%rowtype;
begin
  if not public.is_console_member() then raise exception 'not a console member'; end if;
  update public.events
     set archived = coalesce(p_archived, false), updated_by = p_by, updated_at = now()
   where id = p_event_id
   returning * into v_row;
  if v_row.id is null then raise exception 'no such event'; end if;
  return to_jsonb(v_row);
end;
$function$;

revoke all on function public.set_event_archived(text, boolean, text) from public;
grant execute on function public.set_event_archived(text, boolean, text) to authenticated;

/* -- copy a whole edition's list into the next one ------------ */
create or replace function public.copy_edition_events(p_from integer, p_to integer, p_by text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_count integer := 0;
begin
  if not public.is_console_member() then raise exception 'not a console member'; end if;
  if p_from = p_to then raise exception 'pick a different edition to copy into'; end if;

  insert into public.events (
    id, edition_number, type, num, title, domain, description, rounds,
    team_label, team_min, team_max, fee_amount, prize, poc, eligibility,
    event_date, archived, sort_order, updated_by
  )
  select e.id || '-e' || p_to, p_to, e.type, e.num, e.title, e.domain, e.description, e.rounds,
         e.team_label, e.team_min, e.team_max, e.fee_amount, e.prize, e.poc, e.eligibility,
         e.event_date, false, e.sort_order, p_by
    from public.events e
   where e.edition_number = p_from
     and not e.archived
  on conflict (id) do nothing;

  get diagnostics v_count = row_count;
  return jsonb_build_object('copied', v_count, 'edition', p_to);
end;
$function$;

revoke all on function public.copy_edition_events(integer, integer, text) from public;
grant execute on function public.copy_edition_events(integer, integer, text) to authenticated;
