-- Profile photo: a small square JPEG inside the profile row (src/integrations/camera/profilePhoto.ts), so it reaches
-- friends through the RPCs that already return avatar_url and disappears with the account.
-- Anything else keeps the old limit of 500 characters (the app never loads remote addresses).
alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check check (
  avatar_url is null
  or char_length(avatar_url) <= 500
  or (char_length(avatar_url) <= 20000 and avatar_url ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
);
