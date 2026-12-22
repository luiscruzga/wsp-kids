CREATE TABLE "call_filter_shares" (
	"filter_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_filter_shares_filter_id_user_id_pk" PRIMARY KEY("filter_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "call_filters" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"cover" text NOT NULL,
	"recipe" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "call_filter_shares" ADD CONSTRAINT "call_filter_shares_filter_id_call_filters_id_fk" FOREIGN KEY ("filter_id") REFERENCES "public"."call_filters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_filter_shares" ADD CONSTRAINT "call_filter_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_filters" ADD CONSTRAINT "call_filters_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "call_filter_shares_user_idx" ON "call_filter_shares" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "call_filters_owner_idx" ON "call_filters" USING btree ("owner_id","created_at");