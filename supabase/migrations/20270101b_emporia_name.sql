-- ====================================================================
-- YUKTI '27 - the marketing arena: its name, its sessions, its blurb
--
-- The events team settled three things for this arena:
--   name    "M²UN" (the marketing arena, printed as M²UN)
--   rounds  the six sessions the management brochure prints for it, in
--           brochure order and with the brochure's own names. The three
--           round names that were on the site before (Consumer Insight
--           Lab, Guerrilla Campaign Launch, Brand War Crucible) were
--           written copy, not brochure text, and are dropped. The
--           brochure gives no description for any session, so none is
--           invented.
--   blurb   the brochure's own description, word for word.
--
-- The title, rounds and description live in public.events, which the
-- console edits and every page reads on load. The console also keeps a
-- per-arena override row (public.event_overrides) that wins over the
-- table, so its rounds are set here too. public/events.json carries the
-- same three things as the offline fallback, and the results cards carry
-- the name in public/results.json.
--
-- Safe to run twice.
-- ====================================================================

update public.events
   set title       = 'M²UN',
       description = 'Where markets meet diplomacy to shape the future of global trade!

Business no longer stops at borders, so a grasp of global markets and international perspectives has become essential. Emporia brings marketing, international trade, consumer affairs and diplomacy together, giving participants the chance to display strategic thinking, global awareness, confidence and the ability to represent a viewpoint professionally.',
       rounds      = '[{"name": "Session 1: The Brand Launch", "desc": ""}, {"name": "Session 2: The Pitch Floor", "desc": ""}, {"name": "Session 3: The Bargain Floor", "desc": ""}, {"name": "Session 4: Market Shock", "desc": ""}, {"name": "Session 5: The Final Deal", "desc": ""}, {"name": "Session 6: The Brand Pitch", "desc": ""}]'::jsonb,
       updated_at  = now()
 where id = 'emporia';

update public.event_overrides
   set rounds = '[{"name": "Session 1: The Brand Launch", "desc": ""}, {"name": "Session 2: The Pitch Floor", "desc": ""}, {"name": "Session 3: The Bargain Floor", "desc": ""}, {"name": "Session 4: Market Shock", "desc": ""}, {"name": "Session 5: The Final Deal", "desc": ""}, {"name": "Session 6: The Brand Pitch", "desc": ""}]'::jsonb
 where event_id = 'emporia';
