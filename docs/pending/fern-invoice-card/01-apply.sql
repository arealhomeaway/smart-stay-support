update public.owner_reviews
set title = 'Review your onboarding invoice',
    onboarding_task_id = 'ded2d937-5ec5-4fc1-899a-40986fce57aa'
where id = '01be095a-f595-4ce6-a718-4bb01ff40c13'
  and title = 'Share the first onboarding invoice with the Active Owner'
  and onboarding_task_id is null;
