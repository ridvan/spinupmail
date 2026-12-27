import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const migrationsDir = path.resolve(process.cwd(), "drizzle");
const SEARCH_MIGRATION = "0015_search_index_triggers.sql";

const applyMigration = (db: DatabaseSync, filename: string) => {
  const sql = fs.readFileSync(path.join(migrationsDir, filename), "utf8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    if (statement.trim()) {
      db.exec(statement);
    }
  }
};

describe("search index migration", () => {
  it("repairs an existing index and keeps it in step from then on", () => {
    const db = new DatabaseSync(":memory:");
    const migrations = fs
      .readdirSync(migrationsDir)
      .filter(name => name.endsWith(".sql"))
      .sort();
    for (const name of migrations.filter(name => name < SEARCH_MIGRATION)) {
      applyMigration(db, name);
    }

    db.exec(`
      INSERT INTO users (id, name, email, created_at, updated_at)
        VALUES ('user', 'User', 'user@example.com', 0, 0);
      INSERT INTO organizations (id, name, slug, created_at)
        VALUES ('org', 'Org', 'org', 0);
      INSERT INTO email_addresses (id, organization_id, user_id, address, local_part, domain)
        VALUES ('inbox', 'org', 'user', 'inbox@example.com', 'inbox', 'example.com');
      INSERT INTO emails (id, address_id, "from", "to", subject)
        VALUES ('first', 'inbox', 'a@b.test', 'inbox@example.com', 'alpha'),
               ('second', 'inbox', 'a@b.test', 'inbox@example.com', 'beta'),
               ('unindexed', 'inbox', 'a@b.test', 'inbox@example.com', 'gamma');
      -- As left behind by a deleted organization, and with rowids that do not
      -- match the emails they belong to.
      INSERT INTO emails_search (subject, sender, sender_address, body_text, email_id)
        VALUES ('deleted', '', '', 'private', 'gone'),
               ('beta', '', '', '', 'second'),
               ('alpha', '', '', '', 'first');
    `);

    applyMigration(db, SEARCH_MIGRATION);

    const search = (term: string) =>
      db
        .prepare(
          `SELECT email_id AS id FROM emails_search WHERE emails_search MATCH ?`
        )
        .all(term)
        .map(row => row.id);
    expect(search("private")).toEqual([]);
    expect(search("alpha")).toEqual(["first"]);
    expect(search("gamma")).toEqual(["unindexed"]);

    db.exec(`DELETE FROM emails WHERE id = 'first'`);
    expect(search("alpha")).toEqual([]);
    expect(search("beta")).toEqual(["second"]);

    db.exec(`DELETE FROM organizations`);
    expect(search("beta OR gamma")).toEqual([]);
  });
});
