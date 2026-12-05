CREATE TABLE "payout_phone_manual_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"phone_hash" text NOT NULL,
	"phone_encrypted" text NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"requested_by" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_phone_manual_requests_status_check" CHECK ("payout_phone_manual_requests"."status" in ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "payout_phone_manual_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payout_phone_manual_requests" ADD CONSTRAINT "payout_phone_manual_requests_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_phone_manual_requests" ADD CONSTRAINT "payout_phone_manual_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_phone_manual_requests" ADD CONSTRAINT "payout_phone_manual_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payout_phone_manual_requests_one_pending_uq" ON "payout_phone_manual_requests" USING btree ("university_id") WHERE "payout_phone_manual_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "payout_phone_manual_requests_university_idx" ON "payout_phone_manual_requests" USING btree ("university_id","created_at");