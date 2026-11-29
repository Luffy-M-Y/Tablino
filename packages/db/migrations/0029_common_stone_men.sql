CREATE TABLE "admin_totp_reset_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_user_id" uuid,
	"actor_user_id" uuid,
	"target_email" varchar(255) NOT NULL,
	"actor_email" varchar(255),
	"target_role" "role" NOT NULL,
	"actor_role" "role",
	"source" varchar(10) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "admin_totp_reset_audit_target_role_check" CHECK ("admin_totp_reset_audit"."target_role"::text IN ('super_admin', 'super_admin_editor', 'super_admin_lector', 'university_admin')),
	CONSTRAINT "admin_totp_reset_audit_source_check" CHECK (("admin_totp_reset_audit"."source" = 'admin' AND "admin_totp_reset_audit"."actor_role"::text = 'super_admin' AND "admin_totp_reset_audit"."actor_email" IS NOT NULL AND "admin_totp_reset_audit"."target_role"::text <> 'super_admin') OR ("admin_totp_reset_audit"."source" = 'script' AND "admin_totp_reset_audit"."actor_role" IS NULL AND "admin_totp_reset_audit"."actor_user_id" IS NULL AND "admin_totp_reset_audit"."actor_email" IS NULL AND "admin_totp_reset_audit"."target_role"::text = 'super_admin'))
);
--> statement-breakpoint
ALTER TABLE "admin_totp_reset_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "admin_totp_reset_audit" ADD CONSTRAINT "admin_totp_reset_audit_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_totp_reset_audit" ADD CONSTRAINT "admin_totp_reset_audit_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_totp_reset_audit_target_created_idx" ON "admin_totp_reset_audit" USING btree ("target_user_id","created_at");--> statement-breakpoint
CREATE INDEX "admin_totp_reset_audit_expires_at_idx" ON "admin_totp_reset_audit" USING btree ("expires_at");