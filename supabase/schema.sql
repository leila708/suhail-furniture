-- ============================================================================
--  أثاثي — مخطط قاعدة البيانات والسياسات الأمنية (Supabase / PostgreSQL)
-- ----------------------------------------------------------------------------
--  طريقة التشغيل:
--    1) أنشئ مشروعًا مجانيًا على https://supabase.com
--    2) افتح: SQL Editor → New query → الصق هذا الملف كاملًا → Run
--    3) من Project Settings → API انسخ Project URL و anon public key
--       وضعهما في assets/js/config.js
--
--  ما يوفره هذا الملف:
--    • أدوار المستخدمين (enum) + ملفات شخصية تنشأ تلقائيًا عند التسجيل
--      (أول حساب يُسجَّل يصبح «المالك»، ومن بعده «بانتظار التفعيل»)
--    • التحقق من صحة كل المدخلات على الخادم (triggers + دوال RPC)
--    • RLS: كل دور يرى ويكتب ما تسمح به مصفوفة الصلاحيات فقط
--    • منح أعمدة محدد (column-level grants): المحرر لا يستطيع لمس
--      deleted_at أو حقول التدقيق حتى عبر طلب API مباشر
--    • دوال Security Definer للإجراءات الحساسة (نسخ، استرجاع، حذف، أدوار…)
--    • استعلامات PostgREST مُعامَلة ⇒ حماية من SQL Injection، والمصادقة
--      عبر JWT في ترويسة Authorization (بدون كوكيز ⇒ لا CSRF)
--
--  ملاحظة أمنية: لا تضع مفتاح service_role في ملفات الواجهة أبدًا.
--  الملف قابل لإعادة التشغيل بأمان (لا يكرر البيانات الأولية).
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- 1) نوع الدور
-- ============================================================================
do $$ begin
  create type public.app_role as enum ('owner', 'admin', 'editor', 'viewer', 'pending');
exception when duplicate_object then null; end $$;

-- ============================================================================
-- 2) الجداول
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  role public.app_role not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{2,40}$'),
  name text not null,
  category text not null,
  price numeric(12,2) not null,
  old_price numeric(12,2),
  w numeric(8,2),
  d numeric(8,2),
  h numeric(8,2),
  delivery numeric(12,2),
  installation numeric(12,2),
  description text,
  img text,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid
);

create index if not exists products_created_at_idx on public.products (created_at desc);
create index if not exists products_active_idx on public.products (deleted_at) where deleted_at is null;

create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.snapshots (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  note text not null default '',
  data jsonb not null,
  auto boolean not null default false,
  product_count integer not null default 0,
  trash_count integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_by_email text not null default ''
);

create index if not exists snapshots_created_at_idx on public.snapshots (created_at desc);

-- ============================================================================
-- 3) الدوال المساعدة (دور المستخدم الحالي)
-- ============================================================================
create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.has_role(variadic p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.my_role() = any (p_roles), false)
$$;

-- ============================================================================
-- 4) الملفات الشخصية: الإنشاء التلقائي + حماية التعديل
-- ============================================================================

-- عند إنشاء حساب في auth.users: أول مستخدم يصبح المالك، والبقية بانتظار التفعيل
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first boolean;
  v_name text;
begin
  -- قفل تسلسلي يمنع تسابق أول مستخدمين للحصول على دور المالك
  perform pg_advisory_xact_lock(918273645);

  select not exists (select 1 from public.profiles) into v_first;

  v_name := btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'full_name', ''), '[<>[:cntrl:]]', '', 'g'));
  v_name := left(v_name, 80);

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    v_name,
    case when v_first then 'owner'::public.app_role else 'pending'::public.app_role end
  )
  on conflict (id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- حماية الملف الشخصي: يُسمح فقط بتغيير الدور عبر set_user_role (علم جلسة محلي)
create or replace function public.guard_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owners_left integer;
begin
  if tg_op = 'INSERT' then
    new.email := lower(coalesce(new.email, ''));
    new.full_name := left(btrim(regexp_replace(coalesce(new.full_name, ''), '[<>[:cntrl:]]', '', 'g')), 80);
    return new;
  end if;

  -- UPDATE
  if new.id is distinct from old.id then
    raise exception 'لا يمكن تغيير معرف المستخدم';
  end if;
  if new.email is distinct from old.email then
    raise exception 'لا يمكن تغيير البريد الإلكتروني من هنا';
  end if;

  if new.role is distinct from old.role then
    if current_setting('app.allow_role_change', true) is distinct from 'on' then
      raise exception 'غير مصرح: تغيير الأدوار متاح للمالك فقط';
    end if;
    if old.role = 'owner' and new.role <> 'owner' then
      select count(*) into owners_left
      from public.profiles
      where role = 'owner' and id <> old.id;
      if owners_left = 0 then
        raise exception 'لا يمكن إزالة آخر مالك للمتجر';
      end if;
    end if;
  end if;

  new.full_name := left(btrim(regexp_replace(coalesce(new.full_name, ''), '[<>[:cntrl:]]', '', 'g')), 80);
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists on_profile_guard on public.profiles;
create trigger on_profile_guard
  before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- ============================================================================
-- 5) التحقق من المنتجات على الخادم (BEFORE INSERT OR UPDATE)
-- ============================================================================
create or replace function public.validate_product()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cats text[] := array['صالونات', 'غرف نوم', 'طاولات', 'خزائن', 'كراسي', 'ديكور', 'أخرى'];
  v_name text;
  v_desc text;
  v_img text;
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'لا يمكن تغيير معرف المنتج';
  end if;

  -- الاسم
  v_name := btrim(regexp_replace(coalesce(new.name, ''), '[\x00-\x1f\x7f]', '', 'g'));
  if char_length(v_name) < 2 then
    raise exception 'اسم المنتج يجب أن يكون حرفين على الأقل';
  end if;
  if char_length(v_name) > 120 then
    raise exception 'اسم المنتج طويل جدًا (الحد 120 حرفًا)';
  end if;
  if v_name ~ '[<>]' then
    raise exception 'الرموز < و > غير مسموحة في اسم المنتج';
  end if;
  new.name := v_name;

  -- الفئة
  if new.category is null or not (new.category = any (cats)) then
    raise exception 'الفئة غير صالحة';
  end if;

  -- الأسعار
  if new.price is null or new.price <= 0 then
    raise exception 'السعر يجب أن يكون أكبر من صفر';
  end if;
  if new.price > 100000000 then
    raise exception 'السعر أكبر من الحد المسموح';
  end if;

  if new.old_price is not null then
    if new.old_price <= 0 then
      raise exception 'السعر القديم غير صالح';
    end if;
    if new.old_price <= new.price then
      raise exception 'السعر القديم يجب أن يكون أكبر من السعر الحالي';
    end if;
    if new.old_price > 100000000 then
      raise exception 'السعر القديم أكبر من الحد المسموح';
    end if;
  end if;

  -- المقاسات (سم)
  if new.w is not null and (new.w <= 0 or new.w > 1000) then
    raise exception 'المقاسات يجب أن تكون بين 0 و1000 سم';
  end if;
  if new.d is not null and (new.d <= 0 or new.d > 1000) then
    raise exception 'المقاسات يجب أن تكون بين 0 و1000 سم';
  end if;
  if new.h is not null and (new.h <= 0 or new.h > 1000) then
    raise exception 'المقاسات يجب أن تكون بين 0 و1000 سم';
  end if;

  -- رسوم التوصيل والتركيب (0 = مجاني / غير مطلوب، null = الافتراضي)
  if new.delivery is not null and (new.delivery < 0 or new.delivery > 1000000) then
    raise exception 'سعر التوصيل يجب أن يكون بين 0 و1,000,000 دج';
  end if;
  if new.installation is not null and (new.installation < 0 or new.installation > 1000000) then
    raise exception 'سعر التركيب يجب أن يكون بين 0 و1,000,000 دج';
  end if;

  -- الوصف
  v_desc := btrim(regexp_replace(coalesce(new.description, ''), '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', ' ', 'g'));
  if char_length(v_desc) > 2000 then
    raise exception 'الوصف طويل جدًا (الحد 2000 حرف)';
  end if;
  if v_desc ~ '[<>]' then
    raise exception 'الرموز < و > غير مسموحة في الوصف';
  end if;
  new.description := nullif(v_desc, '');

  -- الصورة: data:image محسّنة أو مسار داخلي آمن أو https فقط
  v_img := new.img;
  if v_img is not null then
    if char_length(v_img) > 1500000 then
      raise exception 'حجم الصورة كبير جدًا';
    end if;
    if not (
      v_img ~ '^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$'
      or v_img ~ '^assets/(?!.*\.\.)[A-Za-z0-9._/-]+$'
      or v_img ~ '^https://[^[:space:]<>"]+$'
    ) then
      raise exception 'صيغة صورة المنتج غير مسموحة';
    end if;
  end if;

  new.featured := coalesce(new.featured, false);

  if tg_op = 'INSERT' then
    new.id := coalesce(nullif(btrim(new.id), ''), 'p' || replace(gen_random_uuid()::text, '-', ''));
    new.created_at := coalesce(new.created_at, now());
  end if;

  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists on_product_validate on public.products;
create trigger on_product_validate
  before insert or update on public.products
  for each row execute function public.validate_product();

-- ============================================================================
-- 6) التحقق من الإعدادات (نسخة الخادم من validateSettings في store.js)
-- ============================================================================
create or replace function public.validate_settings(p_data jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  src jsonb := coalesce(p_data, '{}'::jsonb);
  d jsonb := jsonb_build_object(
    'name', 'أثاثي',
    'tagline', 'للأثاث المنزلي',
    'phone', '0662492612',
    'whatsapp', '213662492612',
    'address', 'شارع السوق — وسط المدينة',
    'city', 'الجزائر',
    'hours', 'السبت – الخميس: من 9:00 إلى 18:00',
    'hoursNote', 'الجمعة: مغلق',
    'deliveryCity', 2000,
    'installBase', 1500,
    'freeOver', 150000,
    'social', jsonb_build_object(
      'facebook', 'https://www.facebook.com/',
      'instagram', 'https://www.instagram.com/',
      'tiktok', 'https://www.tiktok.com/'
    )
  );
  out jsonb := '{}'::jsonb;
  v text;
  n numeric;
  k text;
  s text;
  ui_toggles jsonb;
  ui_buttons jsonb;
  i int;
  b jsonb;
begin
  if src is null or jsonb_typeof(src) <> 'object' then
    src := '{}'::jsonb;
  end if;

  -- نصوص عامة: الطول + منع < >
  -- name
  v := btrim(coalesce(src ->> 'name', d ->> 'name'));
  if char_length(v) < 1 or char_length(v) > 60 then raise exception 'اسم المتجر يجب أن يكون بين 1 و60 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في اسم المتجر'; end if;
  out := out || jsonb_build_object('name', v);

  -- tagline
  v := btrim(coalesce(src ->> 'tagline', d ->> 'tagline'));
  if char_length(v) > 80 then raise exception 'الشعار النصي يجب أن يكون بين 0 و80 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في الشعار النصي'; end if;
  out := out || jsonb_build_object('tagline', v);

  -- phone
  v := btrim(coalesce(src ->> 'phone', d ->> 'phone'));
  if v !~ '^[0-9+ ]{6,20}$' then raise exception 'رقم الهاتف غير صالح (أرقام فقط، 6 إلى 20 خانة)'; end if;
  out := out || jsonb_build_object('phone', v);

  -- whatsapp (أرقام فقط بصيغة دولية)
  v := regexp_replace(coalesce(src ->> 'whatsapp', d ->> 'whatsapp'), '\D', '', 'g');
  if v !~ '^[0-9]{8,15}$' then raise exception 'رقم واتساب غير صالح (8 إلى 15 رقمًا بالصيغة الدولية بدون +)'; end if;
  out := out || jsonb_build_object('whatsapp', v);

  -- address
  v := btrim(coalesce(src ->> 'address', d ->> 'address'));
  if char_length(v) > 160 then raise exception 'العنوان يجب أن يكون بين 0 و160 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في العنوان'; end if;
  out := out || jsonb_build_object('address', v);

  -- city
  v := btrim(coalesce(src ->> 'city', d ->> 'city'));
  if char_length(v) > 60 then raise exception 'المدينة يجب أن تكون بين 0 و60 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في المدينة'; end if;
  out := out || jsonb_build_object('city', v);

  -- hours
  v := btrim(coalesce(src ->> 'hours', d ->> 'hours'));
  if char_length(v) > 120 then raise exception 'أوقات العمل يجب أن تكون بين 0 و120 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في أوقات العمل'; end if;
  out := out || jsonb_build_object('hours', v);

  -- hoursNote
  v := btrim(coalesce(src ->> 'hoursNote', d ->> 'hoursNote'));
  if char_length(v) > 120 then raise exception 'ملاحظة أوقات العمل يجب أن تكون بين 0 و120 حرفًا'; end if;
  if v ~ '[<>]' then raise exception 'الرموز < و > غير مسموحة في ملاحظة أوقات العمل'; end if;
  out := out || jsonb_build_object('hoursNote', v);

  -- deliveryCity
  v := btrim(coalesce(src ->> 'deliveryCity', d ->> 'deliveryCity'));
  begin
    if v = '' then n := null; else n := v::numeric; end if;
  exception when others then n := null; end;
  if n is null or n < 0 or n > 1000000 then raise exception 'سعر التوصيل داخل المدينة يجب أن يكون بين 0 و1000000'; end if;
  out := out || jsonb_build_object('deliveryCity', n);

  -- installBase
  v := btrim(coalesce(src ->> 'installBase', d ->> 'installBase'));
  begin
    if v = '' then n := null; else n := v::numeric; end if;
  exception when others then n := null; end;
  if n is null or n < 0 or n > 1000000 then raise exception 'سعر التركيب يجب أن يكون بين 0 و1000000'; end if;
  out := out || jsonb_build_object('installBase', n);

  -- freeOver
  v := btrim(coalesce(src ->> 'freeOver', d ->> 'freeOver'));
  begin
    if v = '' then n := null; else n := v::numeric; end if;
  exception when others then n := null; end;
  if n is null or n < 0 or n > 100000000 then raise exception 'حد التوصيل المجاني يجب أن يكون بين 0 و100000000'; end if;
  out := out || jsonb_build_object('freeOver', n);

  -- social
  out := out || jsonb_build_object('social', '{}'::jsonb);
  foreach k in array array['facebook', 'instagram', 'tiktok'] loop
    if src ? 'social' and jsonb_typeof(src -> 'social') = 'object' and (src -> 'social') ? k and jsonb_typeof(src -> 'social' -> k) <> 'null' then
      s := btrim(src -> 'social' ->> k);
    elsif src ? 'social' and jsonb_typeof(src -> 'social') = 'object' then
      s := '';
    else
      s := coalesce(d -> 'social' ->> k, '');
    end if;
    if s <> '' then
      if char_length(s) > 300 or s !~ '^https://[^[:space:]<>"]+$' then
        raise exception 'رابط % يجب أن يبدأ بـ https:// ويكون صالحًا', k;
      end if;
    end if;
    out := jsonb_set(out, array['social', k], to_jsonb(s), true);
  end loop;

  -- ------------------------------------------------------------
  -- إعدادات واجهة التطبيق (يتحكم بها المالك):
  --   toggles: إظهار/إخفاء أزرار وأقسام —   buttons: أزرار جديدة يضيفها المالك
  -- القيم الافتراضية: كل العناصر ظاهرة ولا توجد أزرار مخصّصة
  -- ------------------------------------------------------------
  ui_toggles := '{}'::jsonb;
  foreach k in array array[
    'heroCta', 'trustChips', 'heroStats', 'headerPhone', 'floatWa',
    'navDiscounts', 'navAdmin', 'addProductCta', 'productToolbar',
    'cardActions', 'deliverySection', 'ctaBand', 'footerSocial'
  ] loop
    ui_toggles := ui_toggles || jsonb_build_object(k, true);
  end loop;

  if src ? 'ui' and jsonb_typeof(src -> 'ui') = 'object' then
    if src -> 'ui' ? 'toggles' and jsonb_typeof(src -> 'ui' -> 'toggles') = 'object' then
      foreach k in array array[
        'heroCta', 'trustChips', 'heroStats', 'headerPhone', 'floatWa',
        'navDiscounts', 'navAdmin', 'addProductCta', 'productToolbar',
        'cardActions', 'deliverySection', 'ctaBand', 'footerSocial'
      ] loop
        if src -> 'ui' -> 'toggles' ? k and jsonb_typeof(src -> 'ui' -> 'toggles' -> k) <> 'null' then
          ui_toggles := jsonb_set(
            ui_toggles, array[k],
            case when (src -> 'ui' -> 'toggles' ->> k) in ('true', '1') then 'true'::jsonb else 'false'::jsonb end,
            true
          );
        end if;
      end loop;
    end if;

    ui_buttons := '[]'::jsonb;
    if src -> 'ui' ? 'buttons' and jsonb_typeof(src -> 'ui' -> 'buttons') = 'array' then
      i := 0;
      for b in select value from jsonb_array_elements(src -> 'ui' -> 'buttons') loop
        exit when i >= 6;
        if b is null or jsonb_typeof(b) <> 'object' then continue; end if;
        s := left(btrim(coalesce(b ->> 'label', '')), 40);
        if char_length(s) < 2 then continue; end if;
        if position('<' in s) > 0 or position('>' in s) > 0 then continue; end if;
        if b ->> 'href' is null or b ->> 'href' !~* '^(https?://|tel:|mailto:|#)[^\s<>]*$' then continue; end if;
        ui_buttons := ui_buttons || jsonb_build_object(
          'label', s,
          'href', left(b ->> 'href', 300)
        );
        i := i + 1;
      end loop;
    end if;

    out := out || jsonb_build_object('ui', jsonb_build_object('toggles', ui_toggles, 'buttons', ui_buttons));
  else
    out := out || jsonb_build_object('ui', jsonb_build_object('toggles', ui_toggles, 'buttons', '[]'::jsonb));
  end if;

  return out;
end $$;

-- ============================================================================
-- 7) دوال النسخ الاحتياطية (Snapshots) — داخلية + RPC عامة
-- ============================================================================
create or replace function public._build_snapshot_data()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'version', 1,
    'products', coalesce(
      (select jsonb_agg(to_jsonb(p) order by p.created_at desc)
       from public.products p where p.deleted_at is null),
      '[]'::jsonb
    ),
    'trash', coalesce(
      (select jsonb_agg(to_jsonb(p) order by p.deleted_at desc)
       from public.products p where p.deleted_at is not null),
      '[]'::jsonb
    ),
    'settings', coalesce(
      (select s.data from public.site_settings s where s.id = 1),
      '{}'::jsonb
    )
  )
$$;

create or replace function public._create_snapshot(p_label text, p_note text, p_auto boolean, p_email text)
returns public.snapshots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_label text;
  v_note text;
  v_data jsonb;
  s public.snapshots;
begin
  v_label := btrim(coalesce(p_label, ''));
  if char_length(v_label) < 1 or char_length(v_label) > 80 then
    raise exception 'اسم النسخة يجب أن يكون بين 1 و80 حرفًا';
  end if;
  if v_label ~ '[<>]' then
    raise exception 'الرموز < و > غير مسموحة في اسم النسخة';
  end if;

  v_note := btrim(coalesce(p_note, ''));
  if char_length(v_note) > 300 then
    raise exception 'الملاحظة طويلة جدًا (الحد 300 حرف)';
  end if;
  if v_note ~ '[<>]' then
    raise exception 'الرموز < و > غير مسموحة في الملاحظة';
  end if;

  v_data := public._build_snapshot_data();

  insert into public.snapshots (label, note, data, auto, product_count, trash_count, created_by, created_by_email)
  values (
    v_label,
    v_note,
    v_data,
    coalesce(p_auto, false),
    jsonb_array_length(v_data -> 'products'),
    jsonb_array_length(v_data -> 'trash'),
    auth.uid(),
    left(coalesce(p_email, ''), 120)
  )
  returning * into s;

  -- الاحتفاظ بآخر 30 نسخة تلقائية فقط
  if coalesce(p_auto, false) then
    delete from public.snapshots
    where auto = true
      and id not in (
        select id from public.snapshots where auto = true order by created_at desc limit 30
      );
  end if;

  return s;
end $$;

-- RPC: إنشاء نسخة يدوية (المالك والمدير)
create or replace function public.create_snapshot(p_label text default null, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.snapshots;
  v_label text;
  v_email text;
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: إنشاء النسخ متاح للمالك والمدير فقط';
  end if;

  select email into v_email from public.profiles where id = auth.uid();

  v_label := btrim(coalesce(p_label, ''));
  if v_label = '' then
    v_label := 'نسخة ' || to_char(now(), 'YYYY-MM-DD HH24:MI');
  end if;

  s := public._create_snapshot(v_label, p_note, false, v_email);

  return jsonb_build_object(
    'id', s.id, 'label', s.label, 'note', s.note, 'auto', s.auto,
    'product_count', s.product_count, 'trash_count', s.trash_count,
    'created_at', s.created_at, 'created_by', s.created_by, 'created_by_email', s.created_by_email
  );
end $$;

-- أدوات تحويل آمنة لبيانات JSON المستوردة/المستعادة
create or replace function public._safe_num(p text)
returns numeric
language plpgsql
immutable
as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return btrim(p)::numeric;
exception when others then
  return null;
end $$;

create or replace function public._safe_ts(p text)
returns timestamptz
language plpgsql
immutable
as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return btrim(p)::timestamptz;
exception when others then
  return null;
end $$;

-- RPC: استرجاع نسخة (المالك والمدير) — ينشئ نسخة أمان تلقائية أولًا
create or replace function public.restore_snapshot(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  snap public.snapshots;
  safety public.snapshots;
  v_email text;
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: استرجاع النسخ متاح للمالك والمدير فقط';
  end if;

  select * into snap from public.snapshots where id = p_id;
  if not found then
    raise exception 'النسخة المطلوبة غير موجودة';
  end if;
  if snap.data is null or jsonb_typeof(snap.data) <> 'object'
     or jsonb_typeof(coalesce(snap.data -> 'products', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(snap.data -> 'trash', '[]'::jsonb)) <> 'array' then
    raise exception 'بيانات النسخة غير صالحة';
  end if;

  select email into v_email from public.profiles where id = auth.uid();

  -- 1) نسخة أمان للوضع الحالي قبل أي تغيير
  safety := public._create_snapshot(
    'نسخة أمان قبل الاسترجاع',
    'أُنشئت تلقائيًا قبل استعادة: ' || snap.label,
    true,
    v_email
  );

  -- 2) استبدال المنتجات والمحذوفات
  delete from public.products;

  insert into public.products
    (id, name, category, price, old_price, w, d, h, delivery, installation,
     description, img, featured, created_at, updated_at, deleted_at)
  select
    r ->> 'id',
    r ->> 'name',
    r ->> 'category',
    public._safe_num(r ->> 'price'),
    public._safe_num(r ->> 'old_price'),
    public._safe_num(r ->> 'w'),
    public._safe_num(r ->> 'd'),
    public._safe_num(r ->> 'h'),
    public._safe_num(r ->> 'delivery'),
    public._safe_num(r ->> 'installation'),
    r ->> 'description',
    nullif(r ->> 'img', ''),
    (lower(coalesce(r ->> 'featured', '')) in ('true', 't', '1')),
    coalesce(public._safe_ts(r ->> 'created_at'), now()),
    coalesce(public._safe_ts(r ->> 'updated_at'), now()),
    null
  from jsonb_array_elements(coalesce(snap.data -> 'products', '[]'::jsonb)) r;

  insert into public.products
    (id, name, category, price, old_price, w, d, h, delivery, installation,
     description, img, featured, created_at, updated_at, deleted_at)
  select
    r ->> 'id',
    r ->> 'name',
    r ->> 'category',
    public._safe_num(r ->> 'price'),
    public._safe_num(r ->> 'old_price'),
    public._safe_num(r ->> 'w'),
    public._safe_num(r ->> 'd'),
    public._safe_num(r ->> 'h'),
    public._safe_num(r ->> 'delivery'),
    public._safe_num(r ->> 'installation'),
    r ->> 'description',
    nullif(r ->> 'img', ''),
    (lower(coalesce(r ->> 'featured', '')) in ('true', 't', '1')),
    coalesce(public._safe_ts(r ->> 'created_at'), now()),
    coalesce(public._safe_ts(r ->> 'updated_at'), now()),
    coalesce(public._safe_ts(r ->> 'deleted_at'), now())
  from jsonb_array_elements(coalesce(snap.data -> 'trash', '[]'::jsonb)) r;

  -- 3) الإعدادات المحفوظة في النسخة
  if snap.data ? 'settings' and jsonb_typeof(snap.data -> 'settings') = 'object'
     and snap.data -> 'settings' <> '{}'::jsonb then
    insert into public.site_settings (id, data, updated_at, updated_by)
    values (1, snap.data -> 'settings', now(), auth.uid())
    on conflict (id) do update
      set data = excluded.data, updated_at = now(), updated_by = auth.uid();
  end if;

  return jsonb_build_object(
    'products', (select count(*) from public.products where deleted_at is null),
    'trash', (select count(*) from public.products where deleted_at is not null),
    'safety_snapshot', safety.id
  );
end $$;

-- RPC: استيراد ملف نسخة (المالك والمدير) — ينشئ نسخة أمان تلقائية أولًا
create or replace function public.import_site_data(p_data jsonb, p_label text default 'استيراد ملف')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_products jsonb;
  v_trash jsonb;
  v_settings jsonb;
  v_has_settings boolean := false;
  v_email text;
  v_label text;
  safety public.snapshots;
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: الاستيراد متاح للمالك والمدير فقط';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'ملف النسخة غير صالح';
  end if;

  v_products := coalesce(p_data -> 'products', '[]'::jsonb);
  v_trash := coalesce(p_data -> 'trash', '[]'::jsonb);
  if jsonb_typeof(v_products) <> 'array' then
    raise exception 'ملف النسخة لا يحتوي قائمة منتجات صالحة';
  end if;
  if jsonb_typeof(v_trash) <> 'array' then
    v_trash := '[]'::jsonb;
  end if;

  -- المعرفات: صالحة وفريدة (لا تكرار بين المعروضات والمحذوفات)
  if exists (
    select 1 from (
      select r ->> 'id' as id from jsonb_array_elements(v_products) r
      union all
      select r ->> 'id' from jsonb_array_elements(v_trash) r
    ) t
    where id is null or id !~ '^[a-zA-Z0-9_-]{2,40}$'
  ) then
    raise exception 'ملف النسخة يحتوي معرف منتج غير صالح';
  end if;

  if exists (
    select 1 from (
      select r ->> 'id' as id from jsonb_array_elements(v_products) r
      union all
      select r ->> 'id' from jsonb_array_elements(v_trash) r
    ) t
    group by id having count(*) > 1
  ) then
    raise exception 'ملف النسخة يحتوي معرفات منتجات مكررة';
  end if;

  if p_data ? 'settings' and jsonb_typeof(p_data -> 'settings') = 'object' then
    v_settings := public.validate_settings(p_data -> 'settings');
    v_has_settings := true;
  end if;

  select email into v_email from public.profiles where id = auth.uid();

  v_label := btrim(regexp_replace(coalesce(p_label, ''), '[<>]', '', 'g'));
  if v_label = '' then v_label := 'استيراد ملف'; end if;
  v_label := left(v_label, 80);

  -- نسخة أمان قبل الاستيراد
  safety := public._create_snapshot(v_label, 'نسخة أمان أُنشئت تلقائيًا قبل الاستيراد', true, v_email);

  delete from public.products;

  insert into public.products
    (id, name, category, price, old_price, w, d, h, delivery, installation,
     description, img, featured, created_at, updated_at, deleted_at)
  select
    r ->> 'id',
    r ->> 'name',
    r ->> 'category',
    public._safe_num(r ->> 'price'),
    public._safe_num(r ->> 'old_price'),
    public._safe_num(r ->> 'w'),
    public._safe_num(r ->> 'd'),
    public._safe_num(r ->> 'h'),
    public._safe_num(r ->> 'delivery'),
    public._safe_num(r ->> 'installation'),
    r ->> 'description',
    nullif(r ->> 'img', ''),
    (lower(coalesce(r ->> 'featured', '')) in ('true', 't', '1')),
    coalesce(public._safe_ts(r ->> 'created_at'), now()),
    coalesce(public._safe_ts(r ->> 'updated_at'), now()),
    null
  from jsonb_array_elements(v_products) r;

  insert into public.products
    (id, name, category, price, old_price, w, d, h, delivery, installation,
     description, img, featured, created_at, updated_at, deleted_at)
  select
    r ->> 'id',
    r ->> 'name',
    r ->> 'category',
    public._safe_num(r ->> 'price'),
    public._safe_num(r ->> 'old_price'),
    public._safe_num(r ->> 'w'),
    public._safe_num(r ->> 'd'),
    public._safe_num(r ->> 'h'),
    public._safe_num(r ->> 'delivery'),
    public._safe_num(r ->> 'installation'),
    r ->> 'description',
    nullif(r ->> 'img', ''),
    (lower(coalesce(r ->> 'featured', '')) in ('true', 't', '1')),
    coalesce(public._safe_ts(r ->> 'created_at'), now()),
    coalesce(public._safe_ts(r ->> 'updated_at'), now()),
    coalesce(public._safe_ts(r ->> 'deleted_at'), now())
  from jsonb_array_elements(v_trash) r;

  if v_has_settings then
    insert into public.site_settings (id, data, updated_at, updated_by)
    values (1, v_settings, now(), auth.uid())
    on conflict (id) do update
      set data = excluded.data, updated_at = now(), updated_by = auth.uid();
  end if;

  return jsonb_build_object(
    'products', (select count(*) from public.products where deleted_at is null),
    'trash', (select count(*) from public.products where deleted_at is not null),
    'safety_snapshot', safety.id
  );
end $$;

-- ============================================================================
-- 8) إجراءات المنتجات والمستخدمين والإعدادات
-- ============================================================================

-- حذف ناعم (إلى المحذوفات) — المالك والمدير
create or replace function public.soft_delete_product(p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: الحذف متاح للمالك والمدير فقط';
  end if;
  update public.products
    set deleted_at = now(), deleted_by = auth.uid(), updated_at = now(), updated_by = auth.uid()
    where id = p_id and deleted_at is null;
  if not found then
    raise exception 'المنتج غير موجود أو محذوف مسبقًا';
  end if;
end $$;

-- استعادة من المحذوفات — المالك والمدير
create or replace function public.restore_product(p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: الاستعادة متاحة للمالك والمدير فقط';
  end if;
  update public.products
    set deleted_at = null, deleted_by = null, updated_at = now(), updated_by = auth.uid()
    where id = p_id and deleted_at is not null;
  if not found then
    raise exception 'المنتج غير موجود في المحذوفات';
  end if;
end $$;

-- حذف نهائي — المالك فقط
create or replace function public.purge_product(p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role('owner') then
    raise exception 'غير مصرح: الحذف النهائي متاح للمالك فقط';
  end if;
  delete from public.products where id = p_id and deleted_at is not null;
  if not found then
    raise exception 'المنتج غير موجود في المحذوفات';
  end if;
end $$;

-- حفظ الإعدادات — المالك والمدير
create or replace function public.save_settings(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.has_role('owner', 'admin') then
    raise exception 'غير مصرح: تعديل الإعدادات متاح للمالك والمدير فقط';
  end if;
  v := public.validate_settings(p_data);
  insert into public.site_settings (id, data, updated_at, updated_by)
  values (1, v, now(), auth.uid())
  on conflict (id) do update
    set data = excluded.data, updated_at = now(), updated_by = auth.uid();
  return v;
end $$;

-- تعيين دور مستخدم — المالك فقط + حماية آخر مالك
create or replace function public.set_user_role(p_user uuid, p_role public.app_role)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owners_left integer;
  cur_role public.app_role;
begin
  if public.my_role() is distinct from 'owner' then
    raise exception 'غير مصرح: إدارة الأدوار للمالك فقط';
  end if;
  if p_user = auth.uid() and p_role = 'pending' then
    raise exception 'لا يمكنك تعليق دورك الخاص';
  end if;

  select role into cur_role from public.profiles where id = p_user;
  if not found then
    raise exception 'المستخدم غير موجود';
  end if;

  if cur_role = 'owner' and p_role <> 'owner' then
    select count(*) into owners_left from public.profiles where role = 'owner' and id <> p_user;
    if owners_left = 0 then
      raise exception 'لا يمكن إزالة آخر مالك للمتجر';
    end if;
  end if;

  -- السماح بتغيير الدور لهذه العملية فقط (يقرأه guard_profile)
  perform set_config('app.allow_role_change', 'on', true);
  update public.profiles set role = p_role, updated_at = now() where id = p_user;
  perform set_config('app.allow_role_change', '', true);
end $$;

-- تحديث الاسم الشخصي للمستخدم الحالي
create or replace function public.update_my_name(p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v text;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول';
  end if;
  v := btrim(regexp_replace(coalesce(p_name, ''), '[<>[:cntrl:]]', '', 'g'));
  if char_length(v) < 2 or char_length(v) > 80 then
    raise exception 'الاسم يجب أن يكون بين 2 و80 حرفًا';
  end if;
  update public.profiles set full_name = v, updated_at = now() where id = auth.uid();
  return v;
end $$;

-- ============================================================================
-- 9) الصلاحيات على الجداول + RLS
-- ============================================================================
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.products from anon, authenticated;
revoke all on table public.site_settings from anon, authenticated;
revoke all on table public.snapshots from anon, authenticated;

-- منح القراءة حسب الدور
grant select on table public.profiles to authenticated;            -- RLS: صفه أو المالك
grant select on table public.products to anon, authenticated;      -- RLS: النشط للجميع، والكل للموظفين
grant select on table public.site_settings to anon, authenticated; -- عام
grant select on table public.snapshots to authenticated;           -- RLS: الموظفون فقط

-- منح أعمدة محددة للمنتجات: المحرر/المدير يعدّل المحتوى فقط
-- (لا يستطيع أحد تعديل deleted_at / deleted_by / حقول التدقيق عبر API مباشرة)
grant insert (id, name, category, price, old_price, w, d, h, delivery, installation, description, img, featured)
  on table public.products to authenticated;
grant update (name, category, price, old_price, w, d, h, delivery, installation, description, img, featured)
  on table public.products to authenticated;

-- حذف النسخ من السجل عبر API متاح للمالك والمدير (RLS أدناه)
grant delete on table public.snapshots to authenticated;

-- السماح لخدمة المصادقة بحذف الملف الشخصي عند حذف الحساب (Cascade)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant delete on table public.profiles to supabase_auth_admin;
  end if;
end $$;

-- تفعيل RLS
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.site_settings enable row level security;
alter table public.snapshots enable row level security;

-- ---------- سياسات profiles ----------
drop policy if exists profiles_select_own_or_owner on public.profiles;
create policy profiles_select_own_or_owner on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.has_role('owner'));

-- ---------- سياسات products ----------
drop policy if exists products_select_public on public.products;
create policy products_select_public on public.products
  for select to anon, authenticated
  using (deleted_at is null);

drop policy if exists products_select_staff on public.products;
create policy products_select_staff on public.products
  for select to authenticated
  using (public.has_role('viewer', 'editor', 'admin', 'owner'));

drop policy if exists products_insert_staff on public.products;
create policy products_insert_staff on public.products
  for insert to authenticated
  with check (public.has_role('owner', 'admin', 'editor') and deleted_at is null);

drop policy if exists products_update_staff on public.products;
create policy products_update_staff on public.products
  for update to authenticated
  using (public.has_role('owner', 'admin', 'editor') and deleted_at is null)
  with check (public.has_role('owner', 'admin', 'editor') and deleted_at is null);

-- لا سياسة DELETE على products: الحذف النهائي عبر purge_product فقط (المالك)

-- ---------- سياسات site_settings ----------
drop policy if exists site_settings_select_all on public.site_settings;
create policy site_settings_select_all on public.site_settings
  for select to anon, authenticated
  using (true);

-- لا سياسة INSERT/UPDATE: الكتابة عبر save_settings فقط (تحقق + دور)

-- ---------- سياسات snapshots ----------
drop policy if exists snapshots_select_staff on public.snapshots;
create policy snapshots_select_staff on public.snapshots
  for select to authenticated
  using (public.has_role('owner', 'admin', 'editor', 'viewer'));

drop policy if exists snapshots_delete_admin on public.snapshots;
create policy snapshots_delete_admin on public.snapshots
  for delete to authenticated
  using (public.has_role('owner', 'admin'));

-- لا سياسة INSERT/UPDATE: الإنشاء عبر create_snapshot فقط (لأنشطة الأمان)

-- ============================================================================
-- 10) صلاحيات تنفيذ الدوال
-- ============================================================================

-- الدوال العامة (المساعدة) — منفذة في السياسات
revoke all on function public.my_role() from public, anon, authenticated;
revoke all on function public.has_role(public.app_role[]) from public, anon, authenticated;
grant execute on function public.my_role() to anon, authenticated, service_role;
grant execute on function public.has_role(public.app_role[]) to anon, authenticated, service_role;

-- دوال RPC المتاحة للمستخدمين المسجلين (كل دالة تتحقق من الدور داخليًا)
revoke all on function public.create_snapshot(text, text) from public, anon, authenticated;
revoke all on function public.restore_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.import_site_data(jsonb, text) from public, anon, authenticated;
revoke all on function public.soft_delete_product(text) from public, anon, authenticated;
revoke all on function public.restore_product(text) from public, anon, authenticated;
revoke all on function public.purge_product(text) from public, anon, authenticated;
revoke all on function public.save_settings(jsonb) from public, anon, authenticated;
revoke all on function public.set_user_role(uuid, public.app_role) from public, anon, authenticated;
revoke all on function public.update_my_name(text) from public, anon, authenticated;

grant execute on function public.create_snapshot(text, text) to authenticated, service_role;
grant execute on function public.restore_snapshot(uuid) to authenticated, service_role;
grant execute on function public.import_site_data(jsonb, text) to authenticated, service_role;
grant execute on function public.soft_delete_product(text) to authenticated, service_role;
grant execute on function public.restore_product(text) to authenticated, service_role;
grant execute on function public.purge_product(text) to authenticated, service_role;
grant execute on function public.save_settings(jsonb) to authenticated, service_role;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.update_my_name(text) to authenticated, service_role;

-- الدوال الداخلية ومشغّلات الجداول: غير قابلة للاستدعاء المباشر من العملاء
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.guard_profile() from public, anon, authenticated;
revoke all on function public.validate_product() from public, anon, authenticated;
revoke all on function public.validate_settings(jsonb) from public, anon, authenticated;
revoke all on function public._build_snapshot_data() from public, anon, authenticated;
revoke all on function public._create_snapshot(text, text, boolean, text) from public, anon, authenticated;
revoke all on function public._safe_num(text) from public, anon, authenticated;
revoke all on function public._safe_ts(text) from public, anon, authenticated;

-- ============================================================================
-- 11) البيانات الأولية (تُدرج مرة واحدة فقط)
-- ============================================================================
insert into public.site_settings (id, data, updated_at)
values (
  1,
  $json${
    "name": "أثاثي",
    "tagline": "للأثاث المنزلي",
    "phone": "0662492612",
    "whatsapp": "213662492612",
    "address": "شارع السوق — وسط المدينة",
    "city": "الجزائر",
    "hours": "السبت – الخميس: من 9:00 إلى 18:00",
    "hoursNote": "الجمعة: مغلق",
    "deliveryCity": 2000,
    "installBase": 1500,
    "freeOver": 150000,
    "social": {
      "facebook": "https://www.facebook.com/",
      "instagram": "https://www.instagram.com/",
      "tiktok": "https://www.tiktok.com/"
    }
  }$json$::jsonb,
  now()
)
on conflict (id) do nothing;

insert into public.products
  (id, name, category, price, old_price, w, d, h, delivery, installation, description, featured, created_at)
select
  v.id, v.name, v.category, v.price, v.old_price, v.w, v.d, v.h,
  v.delivery, v.installation, v.description, v.featured,
  now() - (v.ord * interval '1 second')
from (values
  ('p1', 'طقم صالون خشبي كلاسيكي', 'صالونات', 85000, 105000, 240, 95, 90, 2500, 1500,
   'طقم صالون من خشب الزان الطبيعي، 3 مقاعد + كنبة مقعدين + طاولة وسط. التنجيد قماش مقاوم للبقع.', true, 0),
  ('p2', 'غرفة نوم كاملة — خشب زان', 'غرف نوم', 145000, 170000, 200, 180, 110, 4000, 3000,
   'تشمل سرير مزدوج، خزانة 3 أبواب، كومودينو، ومرآة. دهان ورنيش لامع ضد الرطوبة.', true, 1),
  ('p3', 'طاولة سفرة + 6 كراسي', 'طاولات', 62000, null, 180, 90, 76, 2000, 1000,
   'طاولة سفرة قابلة للتمديد تتسع لـ 8 أشخاص عند فتحها، مع 6 كراسي مبطنة.', false, 2),
  ('p4', 'خزانة ملابس 3 أبواب', 'خزائن', 48000, 55000, 150, 60, 200, 2500, 2000,
   'خزانة بثلاثة أبواب ومرآة داخلية، أرفف قابلة للتعديل وقضيب تعليق معدني.', false, 3),
  ('p5', 'كرسي خشبي منحوت', 'كراسي', 7500, null, 45, 50, 95, 1000, 0,
   'كرسي من خشب صلب بنقوش يدوية، مناسب لغرف الاستقبال والمطاعم.', false, 4),
  ('p6', 'سرير أطفال مع درج تخزين', 'غرف نوم', 32000, null, 100, 190, 90, 2000, 1500,
   'سرير أطفال بحواجز أمان ودرج تخزين واسع أسفله. خشب مصقول آمن للأطفال.', false, 5),
  ('p7', 'طاولة تلفاز عصرية', 'طاولات', 18000, 22000, 160, 40, 50, 1500, 800,
   'طاولة تلفاز بتصميم عصري ورفوف مفتوحة لتنظيم الأجهزة والأكسسوارات.', false, 6),
  ('p8', 'مكتب دراسة + رف', 'أخرى', 25000, null, 120, 55, 75, 1500, 800,
   'مكتب دراسة بثلاثة أدراج ورف جداري مطابق، مناسب للطلبة والعمل من المنزل.', false, 7),
  ('p9', 'مرآة بإطار خشبي مزخرف', 'ديكور', 9000, null, 70, 4, 120, 800, 0,
   'مرآة عالية الوضوح بإطار خشبي منقوش، تُعلَّق أفقيًا أو عموديًا.', false, 8),
  ('p10', 'طقم جلوس مودرن (ركنة)', 'صالونات', 95000, null, 280, 170, 85, 3000, 1500,
   'ركنة مودرن بتصميم L، إسفنج عالي الكثافة وقماش قابل للفك والغسل.', true, 9),
  ('p11', 'كومودينو جانبي', 'خزائن', 12000, 15000, 50, 40, 60, 1000, 500,
   'كومودينو بثلاثة أدراج بمقابض معدنية، يوضع بجانب السرير أو في المدخل.', false, 10),
  ('p12', 'طاولة قهوة زجاجية', 'طاولات', 14000, null, 100, 60, 42, 1200, 500,
   'طاولة قهوة بسطح زجاجي مقسّى وهيكل معدني، خفيفة وسهلة التنظيف.', false, 11)
) as v(id, name, category, price, old_price, w, d, h, delivery, installation, description, featured, ord)
where not exists (select 1 from public.products);

-- نسخة البداية (Snapshot) إن لم توجد أي نسخة
do $$
begin
  if not exists (select 1 from public.snapshots) then
    perform public._create_snapshot(
      'نسخة البداية (البيانات الأصلية)',
      'أُنشئت تلقائيًا عند إعداد قاعدة البيانات',
      false,
      'النظام'
    );
  end if;
end $$;

-- ============================================================================
-- 12) المزامنة الحية (Supabase Realtime) — المنتجات والإعدادات فقط
--   (لا نضيف جدول snapshots لأنه يحمل صور base64 كبيرة في بياناته)
-- ============================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.products;
    exception when others then null;
    end;
    begin
      alter publication supabase_realtime add table public.site_settings;
    exception when others then null;
    end;
  end if;
end $$;

-- ============================================================================
-- انتهى — خطوات ما بعد التنفيذ:
--   1) ضع Project URL + anon key في assets/js/config.js
--   2) سجّل أول حساب من: add-product.html → «إنشاء حساب»
--      (أول حساب يصبح المالك تلقائيًا)
--   3) من Authentication → Providers تحقق من إعداد البريد/كلمة المرور
--      (يُفضّل تفعيل تأكيد البريد، مع الانتباه أن أول تسجيل يأخذ دور المالك)
-- ============================================================================
