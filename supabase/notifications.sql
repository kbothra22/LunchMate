-- Phone notifications. Run once in the Supabase SQL editor, after schema.sql and update-2.sql.
-- The URL and publishable key in send_notification() belong to this Supabase project.
-- It is safe to run again.

begin;

create extension if not exists pg_net with schema extensions;

-- One row per phone or browser that has turned notifications on.
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references public.accounts (id) on delete cascade,
  p256dh      text not null check (char_length(p256dh) between 80 and 100),
  auth        text not null check (char_length(auth) between 16 and 40),
  created_at  timestamptz not null default now(),
  -- only real browser push services, so the sender can never be pointed anywhere else
  check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/')
);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.accounts (id) on delete cascade,
  title       text not null,
  body        text not null,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);

-- No policies: the app can only use the two functions below. The sender uses the secret key.
alter table public.push_subscriptions enable row level security;
alter table public.notifications      enable row level security;
revoke all on public.push_subscriptions, public.notifications from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.notifications to service_role;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from accounts where id = auth.uid()) then
    raise exception 'Log in first';
  end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Queue a message, only for people who have a device listening.
create or replace function public.notify_user(p_user uuid, p_title text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, title, body)
  select p_user, left(p_title, 80), left(p_body, 200)
  where exists (select 1 from push_subscriptions where user_id = p_user)
$$;

create or replace function public.notify_kitchen(p_title text, p_body text) returns void
language sql security definer set search_path = public as $$
  select notify_user(id, p_title, p_body) from accounts where role = 'kitchen'
$$;

-- Orders: confirmed, cancelled, and friends joining a group.
-- A problem while notifying never blocks an order.
create or replace function public.notify_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_student text := (select full_name from accounts where id = new.student_id);
  v_when    text := case when new.type = 'week' then 'week of ' else '' end
                    || to_char(new.for_date, 'Dy FMDD Mon') || ' at ' || new.slot;
  v_host    uuid;
  v_people  int;
begin
  if tg_op = 'INSERT' and new.status = 'confirmed' then
    perform notify_user(new.student_id,
      case when new.type = 'week' then 'Your week is reserved' else 'Order confirmed' end, 'Lunch for ' || v_when);
    perform notify_kitchen(case when new.type = 'week' then 'New weekly order' else 'New order' end,
      v_student || ', ' || v_when);
    if new.group_id is not null then
      select host_id into v_host from friend_groups where id = new.group_id;
      if v_host <> new.student_id then
        select count(*) into v_people from orders where group_id = new.group_id and status = 'confirmed';
        perform notify_user(v_host, 'A friend joined your group',
          short_name(v_student) || ' is in. ' || v_people || ' so far, ' || group_percent(v_people) || '% off.');
      end if;
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'confirmed' and new.status = 'cancelled' then
    if auth.uid() = new.student_id then
      perform notify_kitchen('Order cancelled', v_student || ' cancelled ' || v_when);
    else
      perform notify_user(new.student_id, 'Order cancelled',
        'We are closed, so your lunch for ' || v_when || ' is off. Your demo payment is refunded.');
    end if;
  end if;
  return new;
exception when others then
  raise warning 'Notification not queued: %', sqlerrm;
  return new;
end $$;

-- The kitchen's status buttons: tell the student when it is ready, and when a delivery arrives.
create or replace function public.notify_progress() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
begin
  if tg_op = 'UPDATE' and old.stage = new.stage then
    return new;
  end if;
  select * into v_order from orders where id = new.order_id;
  if new.stage = 'ready' then
    perform notify_user(v_order.student_id, 'Your lunch is ready',
      case when v_order.handover = 'pickup'
        then 'Collect it from ' || coalesce((select name from pickup_points where id = v_order.pickup_point_id), 'your pickup point')
        else 'It will be with you shortly' end);
  elsif new.stage = 'collected' and v_order.handover = 'delivery' then
    perform notify_user(v_order.student_id, 'Delivered', 'Your lunch has arrived. Enjoy!');
  end if;
  return new;
exception when others then
  raise warning 'Notification not queued: %', sqlerrm;
  return new;
end $$;

create or replace function public.notify_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_kitchen('New feedback', 'About ' || new.subject || ', rated ' || new.rating || '/5');
  elsif old.status <> new.status or old.reply <> new.reply then
    perform notify_user(new.student_id, 'The kitchen answered your feedback',
      new.subject || ': ' || coalesce(nullif(new.reply, ''), case new.status
        when 'planned' then 'planned' when 'done' then 'done' when 'declined' then 'not possible' else 'received' end));
  end if;
  return new;
exception when others then
  raise warning 'Notification not queued: %', sqlerrm;
  return new;
end $$;

-- Hand each queued message to the send-push function.
create or replace function public.send_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url     := 'https://tbwbjmaftpumhxsddmyn.supabase.co/functions/v1/send-push',
    body    := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'apikey', 'sb_publishable_y1VhnYzxNQ8fw7B74axykA_RCpHx1_f'));
  return new;
exception when others then
  raise warning 'Notification not sent: %', sqlerrm;
  return new;
end $$;

drop trigger if exists notify_on_order on public.orders;
create trigger notify_on_order after insert or update of status on public.orders
  for each row execute function public.notify_order();
drop trigger if exists notify_on_progress on public.order_progress;
create trigger notify_on_progress after insert or update of stage on public.order_progress
  for each row execute function public.notify_progress();
drop trigger if exists notify_on_feedback on public.feedback;
create trigger notify_on_feedback after insert or update of status, reply on public.feedback
  for each row execute function public.notify_feedback();
drop trigger if exists send_on_queue on public.notifications;
create trigger send_on_queue after insert on public.notifications
  for each row execute function public.send_notification();

-- Nobody may queue a message themselves; only the triggers above do.
revoke execute on function public.notify_user(uuid, text, text), public.notify_kitchen(text, text),
  public.notify_order(), public.notify_progress(), public.notify_feedback(), public.send_notification()
  from public, anon, authenticated;
revoke execute on function public.save_push_subscription(text, text, text), public.delete_push_subscription(text)
  from public, anon;
grant execute on function public.save_push_subscription(text, text, text), public.delete_push_subscription(text)
  to authenticated;

commit;
