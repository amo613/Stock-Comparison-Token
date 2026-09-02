CREATE TYPE "public"."perp_market_status" AS ENUM('active', 'reduce_only', 'paused', 'settlement');--> statement-breakpoint
CREATE TYPE "public"."perp_market_type" AS ENUM('index', 'convergence', 'pre_ipo');--> statement-breakpoint
CREATE TABLE "perp_index_point" (
	"ts" timestamp with time zone NOT NULL,
	"market_id" smallint NOT NULL,
	"index" numeric(20, 6) NOT NULL,
	"conf" numeric(20, 6),
	"phase" text NOT NULL,
	"quality" smallint DEFAULT 0 NOT NULL,
	"leverage_max_x10" smallint NOT NULL,
	"inputs" jsonb,
	CONSTRAINT "perp_index_point_market_id_ts_pk" PRIMARY KEY("market_id","ts")
);
--> statement-breakpoint
CREATE TABLE "perp_market" (
	"id" smallint PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"market_type" "perp_market_type" NOT NULL,
	"underlying_id" bigint NOT NULL,
	"token_id" bigint,
	"status" "perp_market_status" DEFAULT 'active' NOT NULL,
	"max_leverage_open_x10" smallint DEFAULT 50 NOT NULL,
	"max_leverage_closed_x10" smallint DEFAULT 20 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "perp_market_symbol_unique" UNIQUE("symbol")
);
--> statement-breakpoint
ALTER TABLE "perp_index_point" ADD CONSTRAINT "perp_index_point_market_id_perp_market_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."perp_market"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perp_market" ADD CONSTRAINT "perp_market_underlying_id_underlying_id_fk" FOREIGN KEY ("underlying_id") REFERENCES "public"."underlying"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perp_market" ADD CONSTRAINT "perp_market_token_id_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."token"("id") ON DELETE no action ON UPDATE no action;