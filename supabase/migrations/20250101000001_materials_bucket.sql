-- Private bucket for uploaded study materials (PDFs).
insert into storage.buckets (id, name, public)
values ('materials', 'materials', false)
on conflict (id) do nothing;
