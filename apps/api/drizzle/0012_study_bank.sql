CREATE TABLE "study_bank_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"pack_id" text NOT NULL,
	"prompt_key" text NOT NULL,
	"question" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_bank_questions" ADD CONSTRAINT "study_bank_questions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "study_bank_pack_prompt_uq" ON "study_bank_questions" USING btree ("pack_id","prompt_key");--> statement-breakpoint
CREATE INDEX "study_bank_pack_created_idx" ON "study_bank_questions" USING btree ("pack_id","created_at");--> statement-breakpoint
CREATE INDEX "study_bank_creator_created_idx" ON "study_bank_questions" USING btree ("created_by","created_at");