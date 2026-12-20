CREATE TABLE "study_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"pack_id" text NOT NULL,
	"from_id" text NOT NULL,
	"to_id" text NOT NULL,
	"question_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"from_score" integer NOT NULL,
	"to_score" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "study_pack_children" (
	"pack_id" text NOT NULL,
	"child_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_pack_children_pack_id_child_id_pk" PRIMARY KEY("pack_id","child_id")
);
--> statement-breakpoint
CREATE TABLE "study_packs" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"subject" text NOT NULL,
	"grade" text,
	"kind" text DEFAULT 'material' NOT NULL,
	"status" text DEFAULT 'generating' NOT NULL,
	"error" text,
	"summary" text,
	"theme" jsonb NOT NULL,
	"vocabulary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_media_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_text" text,
	"focus" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"generated_at" timestamp with time zone,
	"model" text
);
--> statement-breakpoint
CREATE TABLE "study_results" (
	"id" text PRIMARY KEY NOT NULL,
	"pack_id" text NOT NULL,
	"child_id" text NOT NULL,
	"game" text NOT NULL,
	"score" integer NOT NULL,
	"correct" integer NOT NULL,
	"total" integer NOT NULL,
	"stars" integer DEFAULT 0 NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"missed_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_challenges" ADD CONSTRAINT "study_challenges_from_id_users_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_challenges" ADD CONSTRAINT "study_challenges_to_id_users_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_pack_children" ADD CONSTRAINT "study_pack_children_pack_id_study_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."study_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_pack_children" ADD CONSTRAINT "study_pack_children_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_packs" ADD CONSTRAINT "study_packs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_results" ADD CONSTRAINT "study_results_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_challenges_to_idx" ON "study_challenges" USING btree ("to_id","created_at");--> statement-breakpoint
CREATE INDEX "study_challenges_from_idx" ON "study_challenges" USING btree ("from_id","created_at");--> statement-breakpoint
CREATE INDEX "study_challenges_pack_idx" ON "study_challenges" USING btree ("pack_id");--> statement-breakpoint
CREATE INDEX "study_pack_children_child_idx" ON "study_pack_children" USING btree ("child_id");--> statement-breakpoint
CREATE INDEX "study_packs_owner_idx" ON "study_packs" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "study_packs_status_idx" ON "study_packs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "study_results_child_pack_idx" ON "study_results" USING btree ("child_id","pack_id");--> statement-breakpoint
CREATE INDEX "study_results_child_created_idx" ON "study_results" USING btree ("child_id","created_at");