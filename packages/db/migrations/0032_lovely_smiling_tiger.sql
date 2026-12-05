CREATE TABLE "payout_phone_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"phone_hash" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payout_phone_verifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payout_phone_verifications" ADD CONSTRAINT "payout_phone_verifications_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payout_phone_verifications_university_idx" ON "payout_phone_verifications" USING btree ("university_id","created_at");--> statement-breakpoint
CREATE INDEX "payout_phone_verifications_code_idx" ON "payout_phone_verifications" USING btree ("code_hash");