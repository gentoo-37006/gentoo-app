create function public.sync_project_status_after_task_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $func$
begin
  -- Lock both projects in a consistent order for simultaneous opposite moves.
  perform public.recalculate_project_status(least(old.project_id, new.project_id), false);
  perform public.recalculate_project_status(greatest(old.project_id, new.project_id), false);
  return new;
end;
$func$;

revoke all on function public.sync_project_status_after_task_move() from public;

create trigger sync_project_status_after_task_move
  after update of project_id on public.tasks
  for each row when (old.project_id is distinct from new.project_id)
  execute function public.sync_project_status_after_task_move();
