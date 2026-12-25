begin;

-- Only cron and the server may authorize jobs. 0025 installs the worker claim
-- for new environments and for projects that already recorded the old 0019.
revoke all on public.market_sync_runs from public, anon, authenticated;
revoke execute on function public.enqueue_sync_run(text) from public, anon, authenticated;
grant execute on function public.enqueue_sync_run(text) to service_role;

commit;
