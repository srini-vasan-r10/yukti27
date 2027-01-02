-- The hackathon runs in teams of three or four, not two or three.
-- Boumya G, events team, 2 January 2027 9:04 PM: "Hackathon ku participants
-- 3 to 4 nu podanum. It was 2 to 3 I guess."
--
-- public.events is what the site actually reads (src/utils/eventsStore.js folds
-- the row over public/events.json), so the row is the change that goes live.
-- The JSON is corrected in the same commit as the fallback for a page that
-- cannot reach the database, and so the assistant's context is rebuilt from it.
--
-- The events team can make this same edit themselves in seconds from the
-- console: Events tab, the HACKATHON card, Team size label / Min / Max. This
-- statement is the record of the change, not the only way to make it.
update public.events
   set team_label = 'Team of 3 to 4',
       team_min   = 3,
       team_max   = 4,
       updated_at = now()
 where id = 'hackathon-nexus';

-- The bell's shipped fallback copy (public/notifications.json) said two or
-- three in two places. Any row that still carries that wording is corrected
-- here too, so the assistant and the bell cannot say three while the form says
-- two.
update public.notifications
   set message = replace(
         replace(message, 'teams of two or three', 'teams of three or four'),
         'teams of 2 or 3', 'teams of 3 or 4')
 where message like '%teams of two or three%'
    or message like '%teams of 2 or 3%';
