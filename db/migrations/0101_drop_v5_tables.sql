-- The tables of the rejected redesign v5 (migrations 0092, 0095-0098), which no code uses since
-- 2026-12-15 (owner's decision of 2026-12-15, item 70: "Obriši ih"). Each table is dropped only
-- while it holds no rows, so nothing a person wrote is lost; a table with rows stays and the
-- release goes on. The columns of 0093 (gallery_order) and 0094 (max_guests, adults, children)
-- stay: they are part of existing tables, carry defaults or NULLs, and cost nothing.
DO $$
DECLARE
    name text;
    filled boolean;
BEGIN
    FOREACH name IN ARRAY ARRAY[
        'saved_list_item', 'saved_list', 'stay_rules', 'message_image',
        'app_news_seen', 'app_news_translation', 'app_news', 'reported_conversation_view'
    ] LOOP
        -- Names resolve through the search path, as every other migration's do.
        IF to_regclass(quote_ident(name)) IS NOT NULL THEN
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', name) INTO filled;
            IF filled THEN
                RAISE NOTICE 'v5 table % has rows; kept', name;
            ELSE
                EXECUTE format('DROP TABLE %I CASCADE', name);
            END IF;
        END IF;
    END LOOP;
    -- The guard of the record of openings goes with its table, never while the table stays.
    IF to_regclass('reported_conversation_view') IS NULL THEN
        DROP FUNCTION IF EXISTS reported_conversation_view_guard();
    END IF;
END;
$$;
