CREATE TABLE "school_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"child_id" text NOT NULL,
	"day" date NOT NULL,
	"game" text,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mode" text NOT NULL,
	"outcome" text NOT NULL,
	"request_status" text,
	"decision_note" text,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_child_links" (
	"child_id" text PRIMARY KEY NOT NULL,
	"link_id" text NOT NULL,
	"betel_profile_id" text NOT NULL,
	"student_name" text DEFAULT '' NOT NULL,
	"course_name" text DEFAULT '' NOT NULL,
	"gate_enabled" boolean DEFAULT true NOT NULL,
	"gate_mode" text DEFAULT 'strict' NOT NULL,
	"days_ahead" integer DEFAULT 2 NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_sync_status" text DEFAULT 'never' NOT NULL,
	"last_sync_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_confirmations" (
	"child_id" text NOT NULL,
	"duty_key" text NOT NULL,
	"day" date NOT NULL,
	"answer" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_confirmations_child_id_duty_key_day_pk" PRIMARY KEY("child_id","duty_key","day")
);
--> statement-breakpoint
CREATE TABLE "school_duties" (
	"child_id" text NOT NULL,
	"duty_key" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"due_on" date,
	"source" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_duties_child_id_duty_key_pk" PRIMARY KEY("child_id","duty_key")
);
--> statement-breakpoint
CREATE TABLE "school_links" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_id" text NOT NULL,
	"school_host" text NOT NULL,
	"account_hash" text NOT NULL,
	"username_hint" text NOT NULL,
	"token_enc" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "school_checks" ADD CONSTRAINT "school_checks_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_checks" ADD CONSTRAINT "school_checks_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_child_links" ADD CONSTRAINT "school_child_links_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_child_links" ADD CONSTRAINT "school_child_links_link_id_school_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."school_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_confirmations" ADD CONSTRAINT "school_confirmations_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_duties" ADD CONSTRAINT "school_duties_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_links" ADD CONSTRAINT "school_links_parent_id_users_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "school_checks_child_idx" ON "school_checks" USING btree ("child_id","created_at");--> statement-breakpoint
CREATE INDEX "school_checks_day_idx" ON "school_checks" USING btree ("child_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "school_child_links_profile_uq" ON "school_child_links" USING btree ("link_id","betel_profile_id");--> statement-breakpoint
CREATE INDEX "school_duties_due_idx" ON "school_duties" USING btree ("child_id","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "school_links_account_uq" ON "school_links" USING btree ("parent_id","account_hash");--> statement-breakpoint
CREATE INDEX "school_links_parent_idx" ON "school_links" USING btree ("parent_id");