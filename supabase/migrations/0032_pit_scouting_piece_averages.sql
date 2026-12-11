-- Store estimates on the report. Keep the old yes/no answers for report history.
alter table public.pit_scouting_entries
  add column average_autonomous_pieces numeric
    check (average_autonomous_pieces >= 0 and average_autonomous_pieces < 'Infinity'::numeric),
  add column average_teleop_pieces numeric
    check (average_teleop_pieces >= 0 and average_teleop_pieces < 'Infinity'::numeric);

-- Retire the old questions from the form and weighted ranking. Keeping their
-- IDs preserves the prompts and responses on reports from previous seasons.
update public.capability_questions
set active = false, weight = 0
where lower(btrim(category)) in ('endgame', 'robot')
   or (lower(btrim(category)) = 'autonomous'
       and lower(btrim(prompt)) = 'scores game pieces during autonomous?')
   or (lower(btrim(category)) in ('tele-op', 'teleop')
       and lower(btrim(prompt)) = 'scores reliably during tele-op?');
