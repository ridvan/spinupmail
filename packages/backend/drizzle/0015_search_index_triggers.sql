-- Rebuild the search index so each entry shares its email's rowid. This also
-- drops entries whose email is already gone.
DELETE FROM `emails_search`;
--> statement-breakpoint
INSERT INTO `emails_search` (
	`rowid`,
	`subject`,
	`sender`,
	`sender_address`,
	`body_text`,
	`email_id`
)
SELECT
	`rowid`,
	coalesce(`subject`, ''),
	coalesce(`sender`, ''),
	coalesce(`from`, ''),
	coalesce(`body_text`, ''),
	`id`
FROM `emails`;
--> statement-breakpoint
-- Foreign keys cannot reference a virtual table, so deleting an address, user
-- or organization left its emails searchable. Triggers do run on cascades.
CREATE TRIGGER `emails_search_after_email_delete`
AFTER DELETE ON `emails`
BEGIN
	DELETE FROM `emails_search` WHERE `rowid` = old.`rowid`;
END;
