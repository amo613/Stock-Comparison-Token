CREATE TABLE "perp_fill" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"signature" text NOT NULL,
	"event_index" smallint NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"market_id" smallint NOT NULL,
	"owner" text NOT NULL,
	"side" smallint NOT NULL,
	"kind" text NOT NULL,
	"size_units" numeric(20, 6) NOT NULL,
	"price" numeric(20, 6) NOT NULL,
	"fee_usd" numeric(20, 6) NOT NULL,
	"pnl_usd" numeric(20, 6),
	"payout_usd" numeric(20, 6),
	CONSTRAINT "perp_fill_signature_event" UNIQUE("signature","event_index")
);
--> statement-breakpoint
CREATE TABLE "perp_vault_snapshot" (
	"ts" timestamp with time zone PRIMARY KEY NOT NULL,
	"nav_usd" numeric(20, 6) NOT NULL,
	"share_price" numeric(20, 6) NOT NULL,
	"owned_usd" numeric(20, 6) NOT NULL,
	"locked_usd" numeric(20, 6) NOT NULL,
	"traders_pnl_usd" numeric(20, 6) NOT NULL,
	"fee_pool_usd" numeric(20, 6) NOT NULL,
	"insurance_usd" numeric(20, 6) NOT NULL,
	"total_shares" numeric(20, 6) NOT NULL,
	"acc_fee_per_share" numeric(40, 0) NOT NULL,
	"cum_fees_usd" numeric(20, 6) NOT NULL,
	"cum_borrow_fees_usd" numeric(20, 6) NOT NULL,
	"utilization_bps" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "perp_fill" ADD CONSTRAINT "perp_fill_market_id_perp_market_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."perp_market"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "perp_fill_owner_ts" ON "perp_fill" USING btree ("owner","ts");--> statement-breakpoint
CREATE INDEX "perp_fill_market_ts" ON "perp_fill" USING btree ("market_id","ts");