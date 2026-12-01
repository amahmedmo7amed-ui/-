-- بعد ما تعمل حساب من الموقع، حط إيميلك هنا وشغّل السطر
update public.profiles set is_admin = true
where id = (select id from auth.users where email = 'PUT-YOUR-EMAIL@example.com');
