ALTER TABLE "games" ADD COLUMN "source" text DEFAULT 'pandi' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "content_rating" text;--> statement-breakpoint
ALTER TABLE "room_members" ADD COLUMN "wallpaper" jsonb;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "icon_url" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "wallpaper" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "games_source_external_uq" ON "games" USING btree ("source","external_id") WHERE "games"."external_id" is not null;--> statement-breakpoint
CREATE INDEX "games_source_idx" ON "games" USING btree ("source");--> statement-breakpoint
-- Backfill: games with a Roblox place are Roblox games. external_id (universeId) is resolved later by the seed/import.
UPDATE "games" SET "source" = 'roblox' WHERE "roblox_place_id" IS NOT NULL;--> statement-breakpoint
-- Non-curated games added by users are manual entries.
UPDATE "games" SET "source" = 'manual' WHERE "roblox_place_id" IS NULL AND "is_curated" = false AND "created_by" IS NOT NULL;
