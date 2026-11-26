CREATE TABLE "account" (
	"userId" text NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"providerAccountId" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "account_provider_providerAccountId_pk" PRIMARY KEY("provider","providerAccountId")
);
--> statement-breakpoint
CREATE TABLE "blocklist" (
	"phone" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" text PRIMARY KEY NOT NULL,
	"spekoCallId" text,
	"userId" text NOT NULL,
	"placeId" text NOT NULL,
	"placeName" text NOT NULL,
	"placePhone" text NOT NULL,
	"country" text NOT NULL,
	"language" text NOT NULL,
	"kind" text NOT NULL,
	"parentCallId" text,
	"task" text NOT NULL,
	"callerPhone" text,
	"status" text NOT NULL,
	"outcome" text,
	"summaryEn" text,
	"details" jsonb,
	"turns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steerCount" integer DEFAULT 0 NOT NULL,
	"wrapUpSent" boolean DEFAULT false NOT NULL,
	"reservedUsd" numeric NOT NULL,
	"costUsd" numeric,
	"routes" jsonb,
	"shareTranscript" boolean DEFAULT false NOT NULL,
	"idempotencyKey" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"endedAt" timestamp,
	CONSTRAINT "calls_spekoCallId_unique" UNIQUE("spekoCallId"),
	CONSTRAINT "calls_idempotencyKey_unique" UNIQUE("idempotencyKey")
);
--> statement-breakpoint
CREATE TABLE "refusals" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"text" text NOT NULL,
	"reason" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sessionToken" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"expires" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text,
	"emailVerified" timestamp,
	"image" text,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verificationToken" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp NOT NULL,
	CONSTRAINT "verificationToken_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;