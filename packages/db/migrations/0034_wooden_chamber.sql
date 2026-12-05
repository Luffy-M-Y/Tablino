CREATE TABLE "university_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"amount_xof" integer NOT NULL,
	"operator" text NOT NULL,
	"operator_reference" varchar(64) NOT NULL,
	"transferred_at" timestamp with time zone NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "university_payouts_amount_check" CHECK ("university_payouts"."amount_xof" > 0)
);
--> statement-breakpoint
ALTER TABLE "university_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "university_payouts" ADD CONSTRAINT "university_payouts_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "university_payouts" ADD CONSTRAINT "university_payouts_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "university_payouts_operator_reference_uq" ON "university_payouts" USING btree ("operator","operator_reference");--> statement-breakpoint
CREATE INDEX "university_payouts_university_idx" ON "university_payouts" USING btree ("university_id","transferred_at");