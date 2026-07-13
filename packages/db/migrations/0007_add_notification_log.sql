CREATE TABLE "notification_log" (
	"onchain_sub_id" numeric(78, 0) NOT NULL,
	"event_type" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_log_onchain_sub_id_event_type_pk" PRIMARY KEY("onchain_sub_id","event_type")
);
