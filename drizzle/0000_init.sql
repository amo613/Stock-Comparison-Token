CREATE TYPE "public"."route_kind" AS ENUM('amm', 'issuer_mint');--> statement-breakpoint
CREATE TYPE "public"."token_category" AS ENUM('spot', 'leveraged', 'pre_ipo');--> statement-breakpoint
CREATE TYPE "public"."tradability" AS ENUM('liquid', 'illiquid', 'issuer_only', 'dead');--> statement-breakpoint
CREATE TABLE "access_route" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"token_id" bigint NOT NULL,
	"kind" "route_kind" NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"requires_kyc" boolean,
	"min_size_usd" numeric(20, 2),
	"price_public" boolean DEFAULT false NOT NULL,
	"notes" text,
	CONSTRAINT "access_route_token_kind" UNIQUE("token_id","kind")
);
--> statement-breakpoint
CREATE TABLE "alert" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"token_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"threshold_value" numeric(20, 8),
	"channel" text DEFAULT 'email' NOT NULL,
	"destination" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_fired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "config" (
	"key" text PRIMARY KEY NOT NULL,
	"value" numeric NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "discovery_candidate" (
	"mint" text PRIMARY KEY NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"check_count" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'pending_review' NOT NULL,
	"reject_reason" text,
	"guessed_ticker" text,
	"guessed_issuer" text,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "discovery_run" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"source" text NOT NULL,
	"candidates_seen" integer DEFAULT 0 NOT NULL,
	"new_tokens" integer DEFAULT 0 NOT NULL,
	"status_changes" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "issuer" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"legal_entity" text,
	"domicile" text,
	"instrument_type" text,
	"collateral_type" text,
	"custodian" text,
	"mint_authorities" text[],
	"symbol_suffix" text,
	"redeemable" boolean,
	"redeem_requires_kyc" boolean,
	"redeem_min_size_usd" numeric(20, 2),
	"mint_requires_kyc" boolean,
	"primary_price_public" boolean DEFAULT false NOT NULL,
	"public_api_base" text,
	"proof_of_reserves_url" text,
	"attestation_url" text,
	"legal_docs_url" text,
	"risk_notes" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issuer_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "issuer_price" (
	"ts" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"price" numeric(20, 8) NOT NULL,
	"source" text NOT NULL,
	"is_halted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "issuer_price_token_id_source_ts_pk" PRIMARY KEY("token_id","source","ts")
);
--> statement-breakpoint
CREATE TABLE "pool" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"address" text NOT NULL,
	"dex" text NOT NULL,
	"token_id" bigint NOT NULL,
	"quote_symbol" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "pool_address_unique" UNIQUE("address")
);
--> statement-breakpoint
CREATE TABLE "price_ohlc_1h" (
	"bucket" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"open" numeric(20, 8) NOT NULL,
	"high" numeric(20, 8) NOT NULL,
	"low" numeric(20, 8) NOT NULL,
	"close" numeric(20, 8) NOT NULL,
	CONSTRAINT "price_ohlc_1h_token_id_bucket_pk" PRIMARY KEY("token_id","bucket")
);
--> statement-breakpoint
CREATE TABLE "price_ohlc_1m" (
	"bucket" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"open" numeric(20, 8) NOT NULL,
	"high" numeric(20, 8) NOT NULL,
	"low" numeric(20, 8) NOT NULL,
	"close" numeric(20, 8) NOT NULL,
	CONSTRAINT "price_ohlc_1m_token_id_bucket_pk" PRIMARY KEY("token_id","bucket")
);
--> statement-breakpoint
CREATE TABLE "price_point" (
	"ts" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"price" numeric(20, 8) NOT NULL,
	"liquidity_usd" numeric(20, 2),
	"block_id" bigint,
	"src_updated_at" timestamp with time zone,
	"source" text DEFAULT 'jupiter' NOT NULL,
	CONSTRAINT "price_point_token_id_ts_pk" PRIMARY KEY("token_id","ts")
);
--> statement-breakpoint
CREATE TABLE "quote" (
	"ts" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"side" text NOT NULL,
	"size_usd" integer NOT NULL,
	"exec_price" numeric(20, 8) NOT NULL,
	"price_impact_bps" integer,
	"route" jsonb,
	CONSTRAINT "quote_token_id_side_size_usd_ts_pk" PRIMARY KEY("token_id","side","size_usd","ts")
);
--> statement-breakpoint
CREATE TABLE "reference_price" (
	"ts" timestamp with time zone NOT NULL,
	"underlying_id" bigint NOT NULL,
	"source" text DEFAULT 'pyth' NOT NULL,
	"price" numeric(20, 8) NOT NULL,
	"conf" numeric(20, 8),
	"publish_time" timestamp with time zone,
	"is_stale" boolean DEFAULT false NOT NULL,
	CONSTRAINT "reference_price_underlying_id_source_ts_pk" PRIMARY KEY("underlying_id","source","ts")
);
--> statement-breakpoint
CREATE TABLE "shares_multiplier_history" (
	"token_id" bigint NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"shares_multiplier" numeric(30, 18) NOT NULL,
	"source" text,
	CONSTRAINT "shares_multiplier_history_token_id_changed_at_pk" PRIMARY KEY("token_id","changed_at")
);
--> statement-breakpoint
CREATE TABLE "swap_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"signature" text,
	"wallet" text,
	"token_id" bigint,
	"side" text,
	"size_usd" numeric(20, 2),
	"exec_price" numeric(20, 8),
	"fee_bps" integer,
	"status" text DEFAULT 'submitted' NOT NULL,
	CONSTRAINT "swap_log_signature_unique" UNIQUE("signature")
);
--> statement-breakpoint
CREATE TABLE "token" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"mint" text NOT NULL,
	"underlying_id" bigint,
	"issuer_id" bigint NOT NULL,
	"symbol" text,
	"name" text,
	"decimals" smallint NOT NULL,
	"is_token_2022" boolean DEFAULT false NOT NULL,
	"jupiter_verified" boolean DEFAULT false NOT NULL,
	"category" "token_category" DEFAULT 'spot' NOT NULL,
	"leverage_factor" smallint,
	"leverage_direction" text,
	"shares_multiplier" numeric(30, 18) DEFAULT '1' NOT NULL,
	"shares_multiplier_at" timestamp with time zone,
	"pending_multiplier" numeric(30, 18),
	"pending_multiplier_at" timestamp with time zone,
	"multiplier_source" text DEFAULT 'assumed_one' NOT NULL,
	"tradability" "tradability" DEFAULT 'dead' NOT NULL,
	"tradability_since" timestamp with time zone,
	"pass_streak" smallint DEFAULT 0 NOT NULL,
	"fail_streak" smallint DEFAULT 0 NOT NULL,
	"mapping_confirmed" boolean DEFAULT false NOT NULL,
	"mapping_source" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "token_mint_unique" UNIQUE("mint")
);
--> statement-breakpoint
CREATE TABLE "token_latest" (
	"token_id" bigint PRIMARY KEY NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"price" numeric(20, 8),
	"price_scaled" numeric(20, 8),
	"ref_price" numeric(20, 8),
	"ref_is_stale" boolean,
	"fair_value" numeric(20, 8),
	"spread_vs_fair_bps" integer,
	"issuer_price" numeric(20, 8),
	"liquidity_usd" numeric(20, 2),
	"volume_24h_usd" numeric(20, 2),
	"traders_24h" integer,
	"holder_count" integer,
	"exec_price_1k" numeric(20, 8),
	"exec_price_10k" numeric(20, 8),
	"exec_price_100k" numeric(20, 8),
	"depth_1k_bps" integer,
	"price_block_id" bigint,
	"src_updated_at" timestamp with time zone,
	"change_24h_pct" numeric(10, 4)
);
--> statement-breakpoint
CREATE TABLE "token_metrics" (
	"ts" timestamp with time zone NOT NULL,
	"token_id" bigint NOT NULL,
	"liquidity_usd" numeric(20, 2),
	"volume_24h_usd" numeric(20, 2),
	"traders_24h" integer,
	"holder_count" integer,
	"pool_count" smallint,
	"depth_1k_bps" integer,
	"depth_10k_bps" integer,
	"depth_100k_bps" integer,
	"spread_vs_fair_bps" integer,
	CONSTRAINT "token_metrics_token_id_ts_pk" PRIMARY KEY("token_id","ts")
);
--> statement-breakpoint
CREATE TABLE "underlying" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticker" text NOT NULL,
	"name" text NOT NULL,
	"isin" text,
	"exchange" text,
	"asset_class" text DEFAULT 'equity' NOT NULL,
	"is_pre_ipo" boolean DEFAULT false NOT NULL,
	"issuer_count" smallint DEFAULT 0 NOT NULL,
	"pyth_feed_id" text,
	"logo_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "underlying_ticker_exchange" UNIQUE("ticker","exchange")
);
--> statement-breakpoint
CREATE TABLE "watchlist" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"underlying_id" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watchlist_wallet_underlying" UNIQUE("wallet","underlying_id")
);
--> statement-breakpoint
ALTER TABLE "access_route" ADD CONSTRAINT "access_route_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer_price" ADD CONSTRAINT "issuer_price_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pool" ADD CONSTRAINT "pool_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_ohlc_1h" ADD CONSTRAINT "price_ohlc_1h_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_ohlc_1m" ADD CONSTRAINT "price_ohlc_1m_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_point" ADD CONSTRAINT "price_point_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_price" ADD CONSTRAINT "reference_price_underlying_id_underlying_id_fk" FOREIGN KEY ("underlying_id") REFERENCES "public"."underlying"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares_multiplier_history" ADD CONSTRAINT "shares_multiplier_history_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_log" ADD CONSTRAINT "swap_log_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token" ADD CONSTRAINT "token_underlying_id_underlying_id_fk" FOREIGN KEY ("underlying_id") REFERENCES "public"."underlying"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token" ADD CONSTRAINT "token_issuer_id_issuer_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token_latest" ADD CONSTRAINT "token_latest_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token_metrics" ADD CONSTRAINT "token_metrics_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist" ADD CONSTRAINT "watchlist_underlying_id_underlying_id_fk" FOREIGN KEY ("underlying_id") REFERENCES "public"."underlying"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_active" ON "alert" USING btree ("token_id") WHERE "alert"."is_active";--> statement-breakpoint
CREATE INDEX "candidate_status" ON "discovery_candidate" USING btree ("status","last_checked_at");--> statement-breakpoint
CREATE INDEX "pool_token" ON "pool" USING btree ("token_id") WHERE "pool"."is_active";--> statement-breakpoint
CREATE INDEX "token_underlying" ON "token" USING btree ("underlying_id") WHERE "token"."is_active";--> statement-breakpoint
CREATE INDEX "token_tradability" ON "token" USING btree ("tradability") WHERE "token"."is_active";--> statement-breakpoint
CREATE INDEX "token_issuer" ON "token" USING btree ("issuer_id") WHERE "token"."is_active";--> statement-breakpoint
CREATE INDEX "token_category" ON "token" USING btree ("category") WHERE "token"."is_active";--> statement-breakpoint
CREATE INDEX "underlying_comparable" ON "underlying" USING btree ("issuer_count") WHERE "underlying"."is_active";