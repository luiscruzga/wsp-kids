CREATE TABLE "chore_tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"child_id" text NOT NULL,
	"title" text NOT NULL,
	"emoji" text DEFAULT '⭐' NOT NULL,
	"reward_minutes" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"photo_media_id" text,
	"request_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"due_on" date
);
--> statement-breakpoint
CREATE TABLE "time_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"child_id" text NOT NULL,
	"minutes" integer NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"granted_minutes" integer,
	"task_id" text,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "usage_days" ADD COLUMN "bonus_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chore_tasks" ADD CONSTRAINT "chore_tasks_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_tasks" ADD CONSTRAINT "chore_tasks_photo_media_id_media_id_fk" FOREIGN KEY ("photo_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_tasks" ADD CONSTRAINT "chore_tasks_request_id_time_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."time_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_tasks" ADD CONSTRAINT "chore_tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chore_tasks" ADD CONSTRAINT "chore_tasks_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_requests" ADD CONSTRAINT "time_requests_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_requests" ADD CONSTRAINT "time_requests_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chore_tasks_child_idx" ON "chore_tasks" USING btree ("child_id","status","created_at");--> statement-breakpoint
CREATE INDEX "time_requests_child_idx" ON "time_requests" USING btree ("child_id","status","created_at");