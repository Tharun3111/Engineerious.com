CREATE TABLE "models" (
	"slug" text PRIMARY KEY NOT NULL,
	"lab" text NOT NULL,
	"spec" jsonb NOT NULL,
	"ratings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rated_on" date,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rating_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
