ALTER TABLE "child_settings" ADD COLUMN "blocked_room_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "child_settings" ADD COLUMN "blocked_friend_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "child_settings" ADD COLUMN "chat_blocked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "child_settings" ADD COLUMN "games_blocked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "child_settings" ADD COLUMN "app_blocked" boolean DEFAULT false NOT NULL;