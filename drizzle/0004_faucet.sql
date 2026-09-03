CREATE TABLE "faucet_request" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"wallet" text NOT NULL,
	"ip_hash" text,
	"kind" text NOT NULL,
	"amount" numeric(20, 9) NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"signature" text,
	"error" text,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "faucet_wallet_ts" ON "faucet_request" USING btree ("wallet","ts");--> statement-breakpoint
CREATE INDEX "faucet_ip_ts" ON "faucet_request" USING btree ("ip_hash","ts");