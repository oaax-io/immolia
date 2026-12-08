import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Plus, Mail, Phone, Shield, KeyRound, Pencil, Copy, RefreshCw, ShieldCheck, Target } from "lucide-react";
import { CommissionTargetsDialog } from "@/components/commission/CommissionTargetsDialog";
import { RolePermissionsDialog } from "@/components/team/RolePermissionsDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { useTenantInvitations, createTenantInvitation, TENANT_INVITE_ROLES, INVITE_ROLE_LABEL } from "@/lib/invitations";
import { InviteLinkBox, InvitationTable } from "@/components/invitations/InvitationUI";

export const Route = createFileRoute("/_app/team")({ component: TeamPage });

const ROLES = ["owner", "admin", "manager", "agent", "assistant"] as const;
const COMMISSION_TIERS = ["Junior", "Senior", "Partner", "Inhaber"];
const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  owner: "Inhaber",
  admin: "Administrator",
  manager: "Manager",
  agent: "Makler",
  assistant: "Assistenz",
};


function TeamPage() {
  const qc = useQueryClient();
  const { user, isSuperadmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    role: "agent" as string,
  });
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [permsOpen, setPermsOpen] = useState(false);

  const meQuery = useQuery({
    queryKey: ["me-team"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const teamQuery = useQuery({
    queryKey: ["team"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone, role, avatar_url, created_at, commission_tier, commission_payout_rate")
        .order("created_at", { ascending: true });

      if (error) throw error;
      // Plattform-Systemowner (getrennt von Tenantrollen)
      const { data: pas } = await supabase.from("platform_admins").select("user_id");
      const superadminIds = new Set((pas ?? []).map((r) => r.user_id));
      return (data ?? []).map((m) => ({ ...m, isSystemowner: superadminIds.has(m.id) }));
    },
    enabled: !!meQuery.data,
  });

  const meIsSystemowner = !!(teamQuery.data ?? []).find((m) => m.id === user?.id)?.isSystemowner;
  const effectiveIsSuperadmin = isSuperadmin || meIsSystemowner;
  const canManage = effectiveIsSuperadmin || meQuery.data?.role === "owner" || meQuery.data?.role === "admin";



  // Neue Mitarbeitende nur noch über die zentrale Einladung (kein Passwort, kein Direkt-Konto).
  const invitations = useTenantInvitations(canManage);
  const create = useMutation({
    mutationFn: async () => {
      if (!form.email.trim()) throw new Error("E-Mail ist erforderlich");
      return createTenantInvitation({ email: form.email.trim(), role: form.role, firstName: form.first_name, lastName: form.last_name });
    },
    onSuccess: (data) => {
      toast.success("Einladung erstellt");
      setCreatedLink(data.token);
      setForm({ first_name: "", last_name: "", email: "", role: "agent" });
      qc.invalidateQueries({ queryKey: ["invitations", "tenant"] });
    },
    onError: (e: Error) => {
      if (e.message.includes("user_limit_reached")) setLimitReached(true);
      else toast.error(e.message);
    },
  });
  const [limitReached, setLimitReached] = useState(false);

  const [editing, setEditing] = useState<any | null>(null);
  const [targetsFor, setTargetsFor] = useState<any | null>(null);

  const initials = (name?: string | null, email?: string | null) =>
    (name || email || "?").split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();


  return (
    <>
      <PageHeader
        i18nKey="team"
        action={
          canManage ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPermsOpen(true)}>
                <ShieldCheck className="mr-1 h-4 w-4" />Rollen & Module
              </Button>
              <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setCreatedLink(null); setLimitReached(false); } }}>
                <DialogTrigger asChild><Button><Plus className="mr-1 h-4 w-4" />Mitarbeiter einladen</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Mitarbeiter einladen</DialogTitle></DialogHeader>
                {limitReached && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                    Benutzerlimit erreicht – Zusatzbenutzer für CHF 29.90/Monat hinzufügen.{" "}
                    <Link to="/settings/billing" className="font-medium underline">Zur Abrechnung</Link>
                  </div>
                )}
                {createdLink ? (
                  <InviteLinkBox token={createdLink} />
                ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>Vorname (optional)</Label><Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
                    <div><Label>Nachname (optional)</Label><Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></div>
                  </div>
                  <div><Label>E-Mail</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                  <div>
                    <Label>Rolle</Label>
                    <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {TENANT_INVITE_ROLES.map((r) => <SelectItem key={r} value={r}>{INVITE_ROLE_LABEL[r]}</SelectItem>)}
                        {meQuery.data?.role === "owner" && <SelectItem value="owner">{INVITE_ROLE_LABEL.owner}</SelectItem>}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Die Person erhält einen Einladungslink, erstellt damit selbst ihr Konto (oder meldet sich mit einem bestehenden an) und nimmt die Einladung an. Es wird kein Passwort vergeben.
                  </p>
                </div>
                )}
                <DialogFooter>
                  {createdLink ? (
                    <Button onClick={() => { setOpen(false); setCreatedLink(null); }}>Fertig</Button>
                  ) : (
                    <>
                      <Button variant="outline" onClick={() => setOpen(false)}>Abbrechen</Button>
                      <Button onClick={() => create.mutate()} disabled={create.isPending}>
                        {create.isPending ? "Wird erstellt…" : "Einladung erstellen"}
                      </Button>
                    </>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
            </div>
          ) : null
        }
      />

      {teamQuery.isLoading ? (
        <div className="rounded-xl border bg-muted/20 p-4 text-sm text-muted-foreground">Team wird geladen…</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(teamQuery.data ?? []).map((m) => (
            <Card key={m.id} className="transition hover:shadow-glow">
              <CardContent className="p-5">
                <div className="flex items-start gap-3">
                  <Avatar className="h-10 w-10">
                    {m.avatar_url ? <AvatarImage src={m.avatar_url} alt={m.full_name || m.email || "Profilbild"} /> : null}
                    <AvatarFallback className="bg-primary text-primary-foreground text-xs">{initials(m.full_name, m.email)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{m.full_name || m.email}</p>
                    <Badge variant="secondary" className={`mt-1 ${m.isSystemowner ? "bg-purple-500/15 text-purple-700 border-purple-500/20" : ""}`}>
                      <Shield className="mr-1 h-3 w-3" />{m.isSystemowner ? "Systemowner" : (ROLE_LABELS[m.role as (typeof ROLES)[number]] ?? m.role)}
                    </Badge>
                  </div>
                </div>
                <div className="mt-3 space-y-1 text-sm text-muted-foreground">
                  {m.email && <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" />{m.email}</p>}
                  {m.phone && <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" />{m.phone}</p>}
                  {(m as any).commission_tier && (
                    <p className="flex items-center gap-2">
                      <Target className="h-3.5 w-3.5" />
                      {(m as any).commission_tier} · {(m as any).commission_payout_rate ?? 50} % Auszahlung
                    </p>
                  )}
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  {(canManage || m.id === user?.id) && (
                    <Button variant="ghost" size="sm" onClick={() => setTargetsFor(m)}>
                      <Target className="mr-1 h-3 w-3" /> Ziele
                    </Button>
                  )}
                  {canManage && !(m.isSystemowner && !effectiveIsSuperadmin) && (
                    <Button variant="outline" size="sm" onClick={() => setEditing(m)}>
                      <Pencil className="mr-1 h-3 w-3" /> Bearbeiten
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {(teamQuery.data ?? []).length === 0 && (
            <p className="col-span-full rounded-xl border border-dashed bg-muted/20 p-6 text-center text-sm text-muted-foreground">
              Noch keine Mitarbeiter angelegt.
            </p>
          )}
        </div>
      )}

      {editing && (
        <EditMemberDialog
          member={editing}
          isSuperadmin={effectiveIsSuperadmin}
          onClose={() => setEditing(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["team"] });
            qc.invalidateQueries({ queryKey: ["my-profile"] });
          }}
        />
      )}

      {targetsFor && (
        <CommissionTargetsDialog
          open
          onOpenChange={(o) => !o && setTargetsFor(null)}
          userId={targetsFor.id}
          userName={targetsFor.full_name || targetsFor.email || "Mitarbeiter"}
          canManage={canManage || targetsFor.id === user?.id}
        />
      )}


      <RolePermissionsDialog open={permsOpen} onOpenChange={setPermsOpen} />

      {canManage && (
        <Card className="mt-6">
          <CardContent className="p-0">
            <div className="border-b p-4"><h2 className="text-base font-semibold">Einladungen</h2>
              <p className="text-sm text-muted-foreground">Offene und frühere Einladungen dieses Unternehmens.</p></div>
            {invitations.isLoading ? <p className="p-4 text-sm text-muted-foreground">Wird geladen…</p> : (
              <InvitationTable rows={invitations.data ?? []} canManage={() => true}
                onChanged={() => qc.invalidateQueries({ queryKey: ["invitations", "tenant"] })} />
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function EditMemberDialog({
  member, isSuperadmin, onClose, onSaved,
}: {
  member: any;
  isSuperadmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tab, setTab] = useState<"profile" | "password" | "commission">("profile");
  const [form, setForm] = useState({
    full_name: member.full_name ?? "",
    email: member.email ?? "",
    phone: member.phone ?? "",
    role: member.role as (typeof ROLES)[number],
  });
  const [commission, setCommission] = useState({
    commission_tier: member.commission_tier ?? "",
    commission_payout_rate:
      member.commission_payout_rate == null ? "50" : String(member.commission_payout_rate),
  });
  const [pw, setPw] = useState("");
  const [generatedPw, setGeneratedPw] = useState<string | null>(null);
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(member.avatar_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // Provisionsangaben werden direkt auf `profiles` geschrieben.
  const saveCommission = useMutation({
    mutationFn: async () => {
      const rate = Number(commission.commission_payout_rate);
      if (Number.isNaN(rate) || rate < 0 || rate > 100)
        throw new Error("Auszahlungssatz muss zwischen 0 und 100 liegen");
      const { error } = await supabase
        .from("profiles")
        .update({
          commission_tier: commission.commission_tier.trim() || null,
          commission_payout_rate: rate,
        } as any)
        .eq("id", member.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Provisionsangaben gespeichert"); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });


  const uploadAvatar = async (blob: Blob, ext: string) => {
    setUploading(true);
    try {
      const path = `avatars/${member.id}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("brand-assets").upload(path, blob, { upsert: true, contentType: "image/jpeg" });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("brand-assets").getPublicUrl(path);
      const { error: dbErr } = await supabase.from("profiles").update({ avatar_url: pub.publicUrl }).eq("id", member.id);
      if (dbErr) throw dbErr;
      setAvatarUrl(pub.publicUrl);
      toast.success("Profilbild aktualisiert");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload fehlgeschlagen");
    } finally {
      setUploading(false);
      setPendingFile(null);
    }
  };

  const onFileSelected = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Bitte eine Bilddatei auswählen");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Maximale Dateigrösse: 5 MB");
      return;
    }
    setPendingFile(file);
  };

  const removeAvatar = async () => {
    const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", member.id);
    if (error) { toast.error(error.message); return; }
    setAvatarUrl(null);
    toast.success("Profilbild entfernt");
    onSaved();
  };

  const allowedRoles: (typeof ROLES)[number][] = isSuperadmin
    ? [...ROLES]
    : ["manager", "agent", "assistant"];

  const invoke = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("team-update-member", {
      body: { user_id: member.id, ...body },
    });
    if (error) throw error;
    if ((data as any)?.error) throw new Error((data as any).error);
    return data as any;
  };

  const saveProfile = useMutation({
    mutationFn: () => invoke({
      action: "update_profile",
      full_name: form.full_name,
      email: form.email,
      phone: form.phone,
      role: form.role,
    }),
    onSuccess: () => { toast.success("Profil aktualisiert"); onSaved(); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const setPassword = useMutation({
    mutationFn: (custom?: string) => invoke({ action: "set_password", password: custom ?? "" }),
    onSuccess: (data) => {
      setGeneratedPw(data.password);
      setPw("");
      toast.success("Passwort gesetzt");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sendReset = useMutation({
    mutationFn: () => invoke({
      action: "send_reset",
      redirect_to: `${window.location.origin}/set-password`,
    }),
    onSuccess: (data) => {
      setResetLink(data.action_link ?? null);
      toast.success("Reset-Link erzeugt");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("In Zwischenablage kopiert");
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{member.full_name || member.email}</DialogTitle>
        </DialogHeader>

        <div className="mb-4 flex gap-1 rounded-lg bg-muted p-1">
          <button
            onClick={() => setTab("profile")}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${tab === "profile" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >Profil</button>
          <button
            onClick={() => setTab("password")}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${tab === "password" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >Passwort</button>
          <button
            onClick={() => setTab("commission")}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${tab === "commission" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >Provision</button>
        </div>

        {tab === "commission" ? (
          <div className="space-y-4">
            <div>
              <Label>Stufe</Label>
              <Select
                value={COMMISSION_TIERS.includes(commission.commission_tier) ? commission.commission_tier : "custom"}
                onValueChange={(v) =>
                  setCommission({ ...commission, commission_tier: v === "custom" ? "" : v })
                }
              >
                <SelectTrigger><SelectValue placeholder="Stufe wählen" /></SelectTrigger>
                <SelectContent>
                  {COMMISSION_TIERS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  <SelectItem value="custom">Eigener Wert…</SelectItem>
                </SelectContent>
              </Select>
              <Input
                className="mt-2"
                placeholder="Eigene Bezeichnung (optional)"
                value={commission.commission_tier}
                onChange={(e) => setCommission({ ...commission, commission_tier: e.target.value })}
              />
            </div>
            <div>
              <Label>Persönlicher Auszahlungssatz (%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                step="1"
                value={commission.commission_payout_rate}
                onChange={(e) => setCommission({ ...commission, commission_payout_rate: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Anteil vom zugeteilten Provisions-Split, den diese Person tatsächlich ausbezahlt bekommt.
                Der Rest verbleibt bei der Agentur.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Schliessen</Button>
              <Button onClick={() => saveCommission.mutate()} disabled={saveCommission.isPending}>
                {saveCommission.isPending ? "Speichern…" : "Speichern"}
              </Button>
            </DialogFooter>
          </div>
        ) : tab === "profile" ? (

          <div className="space-y-3">
            <div className="flex items-center gap-4 rounded-lg border bg-muted/30 p-3">
              <Avatar className="h-16 w-16">
                {avatarUrl ? <AvatarImage src={avatarUrl} alt={form.full_name || "Profilbild"} /> : null}
                <AvatarFallback className="bg-primary text-primary-foreground">
                  {String(form.full_name || form.email || "?").split(" ").map((s: string) => s[0]).slice(0, 2).join("").toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 space-y-2">
                <Label className="text-sm">Profilbild</Label>
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm" disabled={uploading}>
                    <label className="cursor-pointer">
                      {uploading ? "Lädt…" : "Bild hochladen"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFileSelected(f); e.target.value = ""; }}
                      />
                    </label>
                  </Button>
                  {avatarUrl && (
                    <Button variant="ghost" size="sm" onClick={removeAvatar}>Entfernen</Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">JPG oder PNG, max. 5 MB. Nach Auswahl kannst du das Bild zuschneiden und skalieren.</p>
              </div>
            </div>
            {pendingFile && (
              <AvatarResizeDialog
                file={pendingFile}
                uploading={uploading}
                onCancel={() => setPendingFile(null)}
                onConfirm={(blob) => uploadAvatar(blob, "jpg")}
              />
            )}
            <div><Label>Name</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>E-Mail</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Telefon</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            </div>
            <div>
              <Label>Rolle</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as (typeof ROLES)[number] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {allowedRoles.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
                </SelectContent>
              </Select>
              {!isSuperadmin && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Nur Superadmin darf "Inhaber" oder "Administrator" vergeben.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Abbrechen</Button>
              <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>
                {saveProfile.isPending ? "Speichern…" : "Speichern"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <KeyRound className="h-4 w-4" /> Neues Passwort setzen
              </div>
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Eigenes Passwort eingeben (mind. 8 Zeichen)"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                />
                <Button onClick={() => setPassword.mutate(pw)} disabled={setPassword.isPending || pw.length < 8}>
                  Setzen
                </Button>
              </div>
              <Button
                variant="secondary"
                className="mt-2 w-full"
                onClick={() => setPassword.mutate(undefined)}
                disabled={setPassword.isPending}
              >
                <RefreshCw className="mr-1 h-3 w-3" /> Sicheres Passwort generieren
              </Button>
              {generatedPw && (
                <div className="mt-3 rounded-md border bg-background p-2">
                  <p className="text-xs text-muted-foreground">Neues Passwort (jetzt kopieren — nur einmal sichtbar):</p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="flex-1 break-all rounded bg-muted px-2 py-1 text-sm font-mono">{generatedPw}</code>
                    <Button size="sm" variant="outline" onClick={() => copy(generatedPw)}>
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <Mail className="h-4 w-4" /> Reset-Link erzeugen
              </div>
              <p className="text-xs text-muted-foreground">
                Erzeugt einen Recovery-Link, den der Mitarbeiter zum Setzen eines neuen Passworts verwenden kann.
              </p>
              <Button
                className="mt-2 w-full"
                variant="secondary"
                onClick={() => sendReset.mutate()}
                disabled={sendReset.isPending}
              >
                Link erzeugen
              </Button>
              {resetLink && (
                <div className="mt-3 rounded-md border bg-background p-2">
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs font-mono">{resetLink}</code>
                    <Button size="sm" variant="outline" onClick={() => copy(resetLink)}>
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Schließen</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AvatarResizeDialog({
  file,
  uploading,
  onCancel,
  onConfirm,
}: {
  file: File;
  uploading: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleConfirm = async () => {
    if (!imgEl) return;
    const OUT = 512;
    const BOX = 240;
    const coverScale = Math.max(BOX / imgEl.naturalWidth, BOX / imgEl.naturalHeight);
    const effScale = coverScale * zoom;
    const sCrop = BOX / effScale;
    const sx = (imgEl.naturalWidth - sCrop) / 2;
    const sy = (imgEl.naturalHeight - sCrop) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imgEl, sx, sy, sCrop, sCrop, 0, 0, OUT, OUT);
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92),
    );
    if (blob) onConfirm(blob);
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !uploading && onCancel()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Profilbild zuschneiden</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="mx-auto flex h-[240px] w-[240px] items-center justify-center overflow-hidden rounded-xl border bg-muted">
            {imgUrl ? (
              <img
                src={imgUrl}
                alt="Vorschau"
                className="h-full w-full object-cover"
                style={{ transform: `scale(${zoom})` }}
              />
            ) : (
              <span className="text-sm text-muted-foreground">Lädt…</span>
            )}
          </div>
          <div>
            <Label className="mb-1 block text-sm">Zoom: {zoom.toFixed(1)}×</Label>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full accent-primary"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onCancel} disabled={uploading}>
              Abbrechen
            </Button>
            <Button onClick={handleConfirm} disabled={uploading || !imgEl}>
              {uploading ? "Lädt…" : "Übernehmen"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
