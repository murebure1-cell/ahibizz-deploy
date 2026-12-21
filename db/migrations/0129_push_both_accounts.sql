-- One phone, two accounts (the owner's own and the administration's, "Prebaci"): the phone gets the
-- notifications of every account signed in on it, not only of the one in front. A token still
-- names one installed app; it now stands once for each of its accounts. Additive only.
ALTER TABLE native_push_device DROP CONSTRAINT native_push_device_token_key;
ALTER TABLE native_push_device ADD CONSTRAINT native_push_device_token_user_key UNIQUE (token, user_id);
