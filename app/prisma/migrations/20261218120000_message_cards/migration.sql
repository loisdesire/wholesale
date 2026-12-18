-- Tappable cards under a message (store chat), and on a staff draft before it is sent.
-- Nullable, nothing existing changes.
ALTER TABLE "Message" ADD COLUMN "cards" JSONB;
ALTER TABLE "ReplyDraft" ADD COLUMN "cards" JSONB;
