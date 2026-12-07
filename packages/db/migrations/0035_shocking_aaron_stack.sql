CREATE TABLE "payment_checkouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" varchar(20) NOT NULL,
	"session_id" varchar(64) NOT NULL,
	"user_id" uuid NOT NULL,
	"university_id" uuid NOT NULL,
	"amount_xof" integer NOT NULL,
	"transaction_id" varchar(64),
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_checkouts_amount_check" CHECK ("payment_checkouts"."amount_xof" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_checkouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_checkouts" ADD CONSTRAINT "payment_checkouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_checkouts" ADD CONSTRAINT "payment_checkouts_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_checkouts_session_uq" ON "payment_checkouts" USING btree ("provider","session_id");--> statement-breakpoint
CREATE INDEX "payment_checkouts_open_idx" ON "payment_checkouts" USING btree ("provider","created_at") WHERE "payment_checkouts"."completed_at" is null;