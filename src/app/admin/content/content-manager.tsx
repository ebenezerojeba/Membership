"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, ExternalLink, Newspaper, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Textarea, NativeSelect } from "@/components/ui/primitives";
import { Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger, Switch } from "@/components/ui/overlays";
import { EmptyState } from "@/components/admin/page-header";
import { formatDate } from "@/lib/utils";
import { deleteLeaderAction, deleteNewsAction, saveLeaderAction, saveNewsAction } from "./actions";

export type NewsItem = { id: string; title: string; slug: string; category: string; excerpt: string; body: string; status: "draft" | "published"; publishedAt: string | null; authorName: string | null };
export type LeaderItem = { id: string; name: string; position: string; bio: string; order: number; published: boolean };

export function ContentManager({ news, leaders }: { news: NewsItem[]; leaders: LeaderItem[] }) {
  const [editNews, setEditNews] = useState<Partial<NewsItem> | null>(null);
  const [editLeader, setEditLeader] = useState<Partial<LeaderItem> | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message ?? "Saved");
        after?.();
        router.refresh();
      } else toast.error(r.error);
    });

  return (
    <Tabs defaultValue="news">
      <TabsList>
        <TabsTrigger value="news">News &amp; announcements ({news.length})</TabsTrigger>
        <TabsTrigger value="leaders">Leadership ({leaders.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="news" className="mt-6">
        <div className="mb-4 flex justify-end">
          <Button onClick={() => setEditNews({ status: "draft", category: "Announcement" })}>
            <Plus /> New announcement
          </Button>
        </div>
        {news.length ? (
          <Card className="divide-y divide-border">
            {news.map((n) => (
              <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant={n.status === "published" ? "success" : "neutral"}>{n.status}</Badge>
                    <span className="text-xs text-muted-foreground">{n.category}</span>
                  </div>
                  <p className="mt-1 font-medium">{n.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {n.publishedAt ? `Published ${formatDate(n.publishedAt)}` : "Not published"} · {n.authorName ?? "—"}
                  </p>
                </div>
                <div className="flex gap-1">
                  {n.status === "published" && (
                    <Button asChild variant="ghost" size="icon" aria-label="View on site">
                      <a href={`/news/${n.slug}`} target="_blank" rel="noreferrer">
                        <ExternalLink />
                      </a>
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" onClick={() => setEditNews(n)} aria-label="Edit">
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => window.confirm(`Delete “${n.title}”?`) && run(() => deleteNewsAction(n.id))} aria-label="Delete">
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        ) : (
          <EmptyState icon={<Newspaper />} title="No announcements" body="Publish official news and announcements for the public website." />
        )}
      </TabsContent>

      <TabsContent value="leaders" className="mt-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">Only publish leadership details that have been verified with the secretariat. Publishing records you as the verifier.</p>
          <Button onClick={() => setEditLeader({ published: false, order: leaders.length + 1 })}>
            <Plus /> Add leader
          </Button>
        </div>
        {leaders.length ? (
          <Card className="divide-y divide-border">
            {leaders.map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">#{l.order}</span>
                    {l.name}
                  </p>
                  <p className="text-sm text-primary">{l.position}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Badge variant={l.published ? "success" : "neutral"}>{l.published ? "published" : "hidden"}</Badge>
                  <Button variant="ghost" size="icon" onClick={() => setEditLeader(l)} aria-label="Edit">
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => window.confirm(`Remove ${l.name}?`) && run(() => deleteLeaderAction(l.id))} aria-label="Remove">
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        ) : (
          <EmptyState icon={<UserRound />} title="No leaders listed" body="The About page shows a “roster pending” notice until verified leaders are published." />
        )}
      </TabsContent>

      <Dialog open={!!editNews} onOpenChange={(o) => !o && setEditNews(null)}>
        <DialogContent title={editNews?.id ? "Edit announcement" : "New announcement"} className="max-w-2xl">
          <form
            action={(fd) =>
              run(
                () => saveNewsAction({ id: editNews?.id, title: fd.get("title"), category: fd.get("category"), excerpt: fd.get("excerpt"), body: fd.get("body"), status: fd.get("status") }),
                () => setEditNews(null),
              )
            }
            className="space-y-4"
          >
            <Field label="Title">
              <Input name="title" defaultValue={editNews?.title ?? ""} required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category">
                <Input name="category" defaultValue={editNews?.category ?? "Announcement"} required />
              </Field>
              <Field label="Status">
                <NativeSelect name="status" defaultValue={editNews?.status ?? "draft"}>
                  <option value="draft">Draft (not public)</option>
                  <option value="published">Published</option>
                </NativeSelect>
              </Field>
            </div>
            <Field label="Summary" hint="One or two sentences shown in lists.">
              <Textarea name="excerpt" rows={2} defaultValue={editNews?.excerpt ?? ""} />
            </Field>
            <Field label="Body" hint="Separate paragraphs with a blank line. Start a line with “## ” for a sub-heading.">
              <Textarea name="body" rows={10} defaultValue={editNews?.body ?? ""} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditNews(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editLeader} onOpenChange={(o) => !o && setEditLeader(null)}>
        <DialogContent title={editLeader?.id ? "Edit leader" : "Add leader"}>
          <LeaderForm
            initial={editLeader ?? {}}
            pending={pending}
            onCancel={() => setEditLeader(null)}
            onSave={(v) => run(() => saveLeaderAction({ ...v, id: editLeader?.id }), () => setEditLeader(null))}
          />
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}

function LeaderForm({ initial, pending, onSave, onCancel }: { initial: Partial<LeaderItem>; pending: boolean; onSave: (v: Omit<LeaderItem, "id">) => void; onCancel: () => void }) {
  const [published, setPublished] = useState(!!initial.published);
  return (
    <form
      action={(fd) => onSave({ name: String(fd.get("name")), position: String(fd.get("position")), bio: String(fd.get("bio") ?? ""), order: Number(fd.get("order") ?? 0), published })}
      className="space-y-4"
    >
      <Field label="Full name">
        <Input name="name" defaultValue={initial.name ?? ""} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_100px]">
        <Field label="Position">
          <Input name="position" defaultValue={initial.position ?? ""} required placeholder="e.g. State Chairman" />
        </Field>
        <Field label="Order">
          <Input name="order" type="number" min={0} defaultValue={initial.order ?? 0} />
        </Field>
      </div>
      <Field label="Short biography (optional)">
        <Textarea name="bio" rows={3} defaultValue={initial.bio ?? ""} />
      </Field>
      <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
        <span className="text-sm">
          <span className="block font-medium">Publish on the About page</span>
          <span className="text-xs text-muted-foreground">I confirm these details are verified.</span>
        </span>
        <Switch checked={published} onCheckedChange={setPublished} />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
      </div>
    </form>
  );
}
