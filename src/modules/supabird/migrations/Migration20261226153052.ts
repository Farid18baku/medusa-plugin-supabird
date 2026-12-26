import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226153052 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "supabird_announcement" drop constraint if exists "supabird_announcement_product_id_unique";`);
    this.addSql(`create table if not exists "supabird_announcement" ("id" text not null, "product_id" text not null, "status" text check ("status" in ('pending', 'draft', 'scheduled', 'failed', 'existing')) not null default 'pending', "post_id" text null, "error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supabird_announcement_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supabird_announcement_product_id_unique" ON "supabird_announcement" ("product_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_supabird_announcement_deleted_at" ON "supabird_announcement" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "supabird_announcement" cascade;`);
  }

}
