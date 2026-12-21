CREATE UNIQUE INDEX "chests_club_week_uq" ON "chests" USING btree ("user_id","source") WHERE source like 'club:%';--> statement-breakpoint
CREATE UNIQUE INDEX "club_members_one_active_uq" ON "club_members" USING btree ("user_id") WHERE status = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "pets_owner_species_uq" ON "pets" USING btree ("owner_id","species");--> statement-breakpoint
CREATE UNIQUE INDEX "xp_events_once_uq" ON "xp_events" USING btree ("user_id","ref_id") WHERE ref_id like 'parade%';