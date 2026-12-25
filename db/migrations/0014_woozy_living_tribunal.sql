CREATE TABLE "papers" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"abstract" text NOT NULL,
	"authors" jsonb NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"listed_on" date NOT NULL,
	"votes" integer NOT NULL,
	"repo_url" text,
	"summary" jsonb,
	"summary_model" text,
	"summarised_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"hidden_at" timestamp with time zone,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "repos" (
	"id" bigint PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"language" text,
	"license" text NOT NULL,
	"stars" integer NOT NULL,
	"star_history" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"pushed_at" timestamp with time zone NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"hidden_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "story_reports" ALTER COLUMN "story_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "story_reports" ADD COLUMN "paper_id" text;--> statement-breakpoint
CREATE INDEX "papers_listed_idx" ON "papers" USING btree ("listed_on");--> statement-breakpoint
ALTER TABLE "story_reports" ADD CONSTRAINT "story_reports_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_reports" ADD CONSTRAINT "story_reports_one_subject" CHECK (num_nonnulls("story_reports"."story_id", "story_reports"."paper_id") = 1);