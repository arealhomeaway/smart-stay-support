select to_regprocedure('public.send_task_to_owner_item(uuid,text,date)') is not null as current_exists,
       to_regprocedure('public.send_task_to_owner_item_titled(uuid,text,date,text)') is null as wrapper_absent;
