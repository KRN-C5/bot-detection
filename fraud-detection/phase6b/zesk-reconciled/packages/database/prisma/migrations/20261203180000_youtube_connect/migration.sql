-- Channel details shown on the creator's Connected accounts, read from YouTube when the channel is connected or refreshed.
ALTER TABLE "social_accounts" ADD COLUMN "displayName" TEXT;
ALTER TABLE "social_accounts" ADD COLUMN "subscriberCount" BIGINT;
ALTER TABLE "social_accounts" ADD COLUMN "videoCount" INTEGER;
ALTER TABLE "social_accounts" ADD COLUMN "uploadsPlaylistId" TEXT;

-- Ties an authorization attempt to the browser that started it.
ALTER TABLE "oauth_states" ADD COLUMN "bindingHash" TEXT;
CREATE INDEX "oauth_states_expiresAt_idx" ON "oauth_states"("expiresAt");
