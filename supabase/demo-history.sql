-- Optional, for demonstrations only. Gives one student five past lunches so the Feedback
-- section unlocks straight away. Sign up in the app first, put that email below, then run.

insert into public.orders (student_id, type, for_date, slot, handover, pickup_point_id, subtotal_pence, reference)
select u.id, 'single', public.uk_today() - n, '12:30', 'pickup', 'p-library', 500, 'LM-DEMO-' || n
from auth.users u, generate_series(1, 5) as n
where u.email = 'student@example.com';   -- <-- change this

-- To remove them again:
-- delete from public.orders where reference like 'LM-DEMO-%';
